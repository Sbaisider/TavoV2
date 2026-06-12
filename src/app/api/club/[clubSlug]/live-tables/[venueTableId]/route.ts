import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireTenantRole } from "@/lib/rbac";
import { LIVE_TABLE_EDIT_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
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

/**
 * PATCH /api/club/[clubSlug]/live-tables/[venueTableId]
 * Update live status/details for one table. Body: liveStatus?, peopleCount?, payersCount?,
 * paymentSummary?, prName?, notes?, eventId?, expectedUpdatedAt? (obbligatorio se esiste già riga live — Task 5.4).
 * Requires owner, manager, or cassa.
 *
 * Post-update: `syncOperationalReservationFromVenueLive` runs only if the JSON body includes
 * at least one operational field (ADR-LIVE-RES-SYNC-001); pure map geometry patches do not sync.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; venueTableId: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug, venueTableId } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, LIVE_TABLE_EDIT_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Solo owner, manager o cassa possono modificare lo stato tavoli",
        requestId
      ),
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Corpo JSON non valido", requestId),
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
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", msg, requestId, flat),
      { status: 400 }
    );
  }

  const data = parsed.data;

  const result = await liveTableService.updateLiveState(
    tenant.id,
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
      mapCanvasX: data.mapCanvasX,
      mapCanvasY: data.mapCanvasY,
      mapCanvasW: data.mapCanvasW,
      mapCanvasH: data.mapCanvasH,
      mapCanvasRotation: data.mapCanvasRotation,
      expectedUpdatedAt: data.expectedUpdatedAt,
    }
  );

  if (result.ok) {
    const evId = data.eventId ?? result.eventId;
    const triggersReservationSync = livePatchRequestBodyTriggersReservationSync(body);
    if (evId && triggersReservationSync) {
      await reservationsService.syncOperationalReservationFromVenueLive(tenant.id, evId, venueTableId);
    }
    if (evId && result.noOp !== true) {
      publishSerataSync(tenant.id, evId, triggersReservationSync ? ["live", "reservations"] : ["live"]);
    }
    const rowPayload: LiveRow = result.noOp === true ? { ...result.row, noOp: true } : result.row;
    return NextResponse.json(jsonSuccess(rowPayload, requestId));
  }

  if (result.code === LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  if (
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
    result.code === LIVE_CONTEXT_CODES.EVENT_CLOSED ||
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE
  ) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  if (result.code === VENUE_TABLE_LOCATION_MISMATCH_CODE) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  if (result.code === "LIVE_ROW_MISSING") {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  if (result.code === "EVENT_NOT_FOUND" || result.code === LIVE_CONTEXT_CODES.EVENT_NOT_FOUND) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 404 }
    );
  }

  if (result.code === LIVE_TABLE_STALE_WRITE_CODE) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId, {
        currentUpdatedAt: result.currentUpdatedAt ?? "",
      }),
      { status: 409 }
    );
  }

  if (result.code === LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED_CODE) {
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status: 400 });
  }

  return NextResponse.json(
    jsonErrorStructured(result.code, result.message, requestId),
    { status: 400 }
  );
}
