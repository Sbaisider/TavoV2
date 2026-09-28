import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardVenueTableInScope } from "@/lib/club-scope-guard";
import { LIVE_TABLE_EDIT_ROLES } from "@/lib/session";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import * as liveTableService from "@/services/live-table.service";
import * as reservationsService from "@/services/reservations.service";
import { LIVE_CONTEXT_CODES } from "@/services/events/live-context.service";
import { VENUE_TABLE_LOCATION_MISMATCH_CODE } from "@/services/club-tables-audit.service";
import { livePatchRequestBodyTriggersReservationSync } from "@/lib/live-patch-sync-gate";
import {
  LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED_CODE,
  LIVE_TABLE_STALE_WRITE_CODE,
} from "@/lib/optimistic-write-codes";
import { publishSerataSync } from "@/lib/serata-sync-bus";
import { sanitizeRuntimeMapGeometry } from "@/lib/serata-runtime-table-geometry";
import type { LiveRow } from "@/lib/live-row";

const bodySchema = z.object({
  eventId: z.string().optional().nullable(),
  expectedUpdatedAt: z.string().min(1).optional().nullable(),
  liveStatus: z.enum(["FREE", "RESERVED", "ACTIVE"]).optional(),
  peopleCount: z.number().int().nonnegative().optional(),
  payersCount: z.number().int().nonnegative().optional(),
  paymentSummary: z.string().trim().optional().nullable(),
  prName: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  guestName: z.string().trim().optional().nullable(),
  mapCanvasX: z.number().int().optional().nullable(),
  mapCanvasY: z.number().int().optional().nullable(),
  mapCanvasW: z.number().int().optional().nullable(),
  mapCanvasH: z.number().int().optional().nullable(),
  mapCanvasRotation: z.number().int().optional().nullable(),
});

type RouteParams = { clubSlug: string; venueTableId: string };

/**
 * PATCH /api/club/[clubSlug]/live-tables/[venueTableId]
 * Update live status/details for one table. Body: liveStatus?, peopleCount?, payersCount?,
 * paymentSummary?, prName?, notes?, eventId?, expectedUpdatedAt? (obbligatorio se esiste già riga live — Task 5.4).
 * Requires owner, manager, or cassa.
 *
 * Post-update: `syncOperationalReservationFromVenueLive` runs only if the JSON body includes
 * at least one operational field (ADR-LIVE-RES-SYNC-001); pure map geometry patches do not sync.
 */
export const PATCH = withTenantRoute<RouteParams>(
  {
    roles: LIVE_TABLE_EDIT_ROLES,
    roleMessage: "Solo owner, manager o cassa possono modificare lo stato tavoli",
  },
  async (request, ctx) => {
    const { venueTableId } = ctx.params;

    // SC2: a LIMITED member cannot mutate a table outside its location scope.
    const scopeErr = await guardVenueTableInScope(
      ctx.membership.scope,
      ctx.tenant.id,
      venueTableId,
      ctx.requestId
    );
    if (scopeErr) return scopeErr;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("VALIDATION_ERROR", "Corpo JSON non valido", ctx.requestId),
        { status: 400 }
      );
    }

    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      const flat = parsed.error.flatten();
      const msg =
        Object.values(flat.fieldErrors)
          .flat()
          .join(" ") || "Dati non validi";
      return NextResponse.json(jsonErrorStructured("VALIDATION_ERROR", msg, ctx.requestId, flat), {
        status: 400,
      });
    }

    const data = parsed.data;

    // Argine server contro geometria mappa corrotta (off-canvas/negativa/degenerate/rotazione arbitraria):
    // clamp pivot a [0, MAX], W/H entro i bound runtime, rotazione 0|90. La clamp fine a canvas/zone resta client.
    const geometry = sanitizeRuntimeMapGeometry({
      mapCanvasX: data.mapCanvasX,
      mapCanvasY: data.mapCanvasY,
      mapCanvasW: data.mapCanvasW,
      mapCanvasH: data.mapCanvasH,
      mapCanvasRotation: data.mapCanvasRotation,
    });

    const result = await liveTableService.updateLiveState(
      ctx.tenant.id,
      data.eventId ?? null,
      venueTableId,
      {
        liveStatus: data.liveStatus,
        peopleCount: data.peopleCount,
        payersCount: data.payersCount,
        paymentSummary: data.paymentSummary,
        prName: data.prName,
        notes: data.notes,
        guestName: data.guestName,
        mapCanvasX: geometry.mapCanvasX,
        mapCanvasY: geometry.mapCanvasY,
        mapCanvasW: geometry.mapCanvasW,
        mapCanvasH: geometry.mapCanvasH,
        mapCanvasRotation: geometry.mapCanvasRotation,
        expectedUpdatedAt: data.expectedUpdatedAt,
      }
    );

    if (result.ok) {
      const evId = data.eventId ?? result.eventId;
      const triggersReservationSync = livePatchRequestBodyTriggersReservationSync(body);
      if (evId && triggersReservationSync) {
        await reservationsService.syncOperationalReservationFromVenueLive(
          ctx.tenant.id,
          evId,
          venueTableId
        );
      }
      if (evId && result.noOp !== true) {
        publishSerataSync(
          ctx.tenant.id,
          evId,
          triggersReservationSync ? ["live", "reservations"] : ["live"]
        );
      }
      const rowPayload: LiveRow = result.noOp === true ? { ...result.row, noOp: true } : result.row;
      return NextResponse.json(jsonSuccess(rowPayload, ctx.requestId));
    }

    if (
      result.code === LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT ||
      result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
      result.code === LIVE_CONTEXT_CODES.EVENT_CLOSED ||
      result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE ||
      result.code === VENUE_TABLE_LOCATION_MISMATCH_CODE ||
      result.code === "LIVE_ROW_MISSING"
    ) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: 409,
      });
    }

    if (result.code === "EVENT_NOT_FOUND" || result.code === LIVE_CONTEXT_CODES.EVENT_NOT_FOUND) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: 404,
      });
    }

    if (result.code === LIVE_TABLE_STALE_WRITE_CODE) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId, {
          currentUpdatedAt: result.currentUpdatedAt ?? "",
        }),
        { status: 409 }
      );
    }

    if (result.code === LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED_CODE) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: 400,
      });
    }

    return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
      status: 400,
    });
  }
);

/**
 * DELETE /api/club/[clubSlug]/live-tables/[venueTableId]
 * Elimina un tavolo extra di serata (`table_kind = live_event`). Stessi ruoli della creazione
 * (LIVE_TABLE_EDIT_ROLES: owner/manager/cassa). Rifiuta tavoli strutturali (gestiti dal catalogo)
 * e tavoli con prenotazioni attive. Rimuove righe live + record venue table.
 */
export const DELETE = withTenantRoute<RouteParams>(
  {
    roles: LIVE_TABLE_EDIT_ROLES,
    roleMessage: "Solo owner, manager o cassa possono eliminare i tavoli in serata",
  },
  async (request, ctx) => {
    const { venueTableId } = ctx.params;

    // SC2: a LIMITED member cannot delete a table outside its location scope.
    const scopeErr = await guardVenueTableInScope(
      ctx.membership.scope,
      ctx.tenant.id,
      venueTableId,
      ctx.requestId
    );
    if (scopeErr) return scopeErr;

    const row = await venueTablesRepo.getByIdAndTenantId(venueTableId, ctx.tenant.id);
    if (!row) {
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", "Tavolo non trovato", ctx.requestId),
        { status: 404 }
      );
    }

    if (row.tableKind !== "live_event") {
      return NextResponse.json(
        jsonErrorStructured(
          "NOT_LIVE_EVENT_TABLE",
          "Solo i tavoli extra di serata si eliminano da qui. I tavoli del catalogo si gestiscono nella sezione Tavoli.",
          ctx.requestId
        ),
        { status: 409 }
      );
    }

    const counts = await tableReservationsRepo.countByVenueTableIds([venueTableId]);
    const reservationCount = counts.get(venueTableId) ?? 0;
    if (reservationCount > 0) {
      return NextResponse.json(
        jsonErrorStructured(
          "HAS_RESERVATIONS",
          `Impossibile eliminare: ci sono ${reservationCount} prenotazione/i attive su questo tavolo (escluse le annullate).`,
          ctx.requestId,
          { reservationCount }
        ),
        { status: 409 }
      );
    }

    /* [ALLOWED_EXCEPTION · lifecycle] docs/event-table-live-exceptions-policy.md
     * Consentito: delete righe live prima del delete `venue_tables`. Limiti: stesso tenant/id, solo live_event,
     * dopo il check prenotazioni attive. */
    await liveTableService.deleteAllLiveRowsForVenueTable(ctx.tenant.id, venueTableId);
    await venueTablesRepo.removeById(venueTableId);

    if (row.createdForEventId) {
      publishSerataSync(ctx.tenant.id, row.createdForEventId, ["live", "tables"]);
    }

    return NextResponse.json(jsonSuccess({ deleted: true }, ctx.requestId));
  }
);
