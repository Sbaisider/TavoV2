import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardEventInScope } from "@/lib/club-scope-guard";
import { LIVE_TABLE_EDIT_ROLES } from "@/lib/session";
import * as liveTableService from "@/services/live-table.service";
import { LIVE_CONTEXT_CODES } from "@/services/events/live-context.service";
import { publishSerataSync } from "@/lib/serata-sync-bus";

const postBodySchema = z.object({
  eventId: z.string().min(1),
  name: z.string().min(1),
  capacity: z.number().int().nonnegative().optional(),
  zone: z.string().trim().optional().nullable(),
});

/**
 * GET /api/club/[clubSlug]/live-tables?eventId=...
 * List live table state for the event (or active event if eventId omitted).
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const eventId = request.nextUrl.searchParams.get("eventId") || undefined;
  const result = await liveTableService.getLiveStateForEvent(
    ctx.tenant.id,
    eventId,
    ctx.membership.scope
  );

  if (result.ok) {
    return NextResponse.json(
      jsonSuccess(
        {
          eventId: result.eventId,
          liveRows: result.liveRows,
          locationAudit: result.locationAudit,
        },
        ctx.requestId
      )
    );
  }

  if (
    result.code === LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT ||
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
    result.code === LIVE_CONTEXT_CODES.EVENT_CLOSED ||
    result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE
  ) {
    return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
      status: 409,
    });
  }

  return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
    status: 404,
  });
});

/**
 * POST /api/club/[clubSlug]/live-tables
 * Crea un tavolo `venue_tables` con table_kind=live_event per la serata operativa.
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: LIVE_TABLE_EDIT_ROLES,
    roleMessage: "Solo owner, manager o cassa possono gestire i tavoli in serata",
  },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("VALIDATION_ERROR", "Corpo JSON non valido", ctx.requestId),
        { status: 400 }
      );
    }

    const parsed = postBodySchema.safeParse(body);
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

    // SC2: a LIMITED member cannot create serata tables on an out-of-scope event.
    const scopeErr = await guardEventInScope(
      ctx.membership.scope,
      ctx.tenant.id,
      parsed.data.eventId,
      ctx.requestId
    );
    if (scopeErr) return scopeErr;

    const result = await liveTableService.createLiveEventVenueTable(
      ctx.tenant.id,
      parsed.data.eventId,
      {
        name: parsed.data.name,
        capacity: parsed.data.capacity,
        zone: parsed.data.zone,
      }
    );

    if (result.ok) {
      publishSerataSync(ctx.tenant.id, parsed.data.eventId, ["live", "tables"]);
      return NextResponse.json(jsonSuccess({ venueTable: result.venueTable }, ctx.requestId));
    }

    if (result.code === "LIVE_ROW_BOOTSTRAP_FAILED") {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: 500,
      });
    }

    if (
      result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
      result.code === LIVE_CONTEXT_CODES.EVENT_CLOSED ||
      result.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE ||
      result.code === LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT
    ) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: 409,
      });
    }

    return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
      status: 400,
    });
  }
);
