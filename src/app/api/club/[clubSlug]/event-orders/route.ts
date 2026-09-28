import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { isEventInScope } from "@/lib/club-scope-guard";
import * as eventOrdersService from "@/services/event-orders.service";

/**
 * GET /api/club/[clubSlug]/event-orders?eventId=...&reservationId=...
 *
 * Elenco ordini della serata (vista unica). Ogni riga include `source_ui` (origine UI) e dati creatore via join.
 *
 * Query params:
 *   - eventId       (obbligatorio)
 *   - reservationId (opzionale, Ondata 2A): filtra solo gli ordini di quella prenotazione,
 *                   usato da TableOrdersListModal per la lista per-tavolo.
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const eventId = request.nextUrl.searchParams.get("eventId")?.trim() ?? "";
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Query eventId obbligatoria", ctx.requestId),
      { status: 400 }
    );
  }

  const reservationId = request.nextUrl.searchParams.get("reservationId")?.trim() || undefined;

  // SC2 (D3): a LIMITED member out of the event's location scope sees an empty order list.
  if (!(await isEventInScope(ctx.membership.scope, ctx.tenant.id, eventId))) {
    return NextResponse.json(jsonSuccess({ orders: [] }, ctx.requestId));
  }

  const rows = await eventOrdersService.listOrdersForEvent(ctx.tenant.id, eventId, {
    reservationId,
  });
  return NextResponse.json(jsonSuccess({ orders: rows }, ctx.requestId));
});
