import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import { isEventInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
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
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), { status: 403 });
  }

  const eventId = request.nextUrl.searchParams.get("eventId")?.trim() ?? "";
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Query eventId obbligatoria", requestId),
      { status: 400 }
    );
  }

  const reservationId = request.nextUrl.searchParams.get("reservationId")?.trim() || undefined;

  // SC2 (D3): a LIMITED member out of the event's location scope sees an empty order list.
  if (!(await isEventInScope(ctx.membership.scope, tenant.id, eventId))) {
    return NextResponse.json(jsonSuccess({ orders: [] }, requestId));
  }

  const rows = await eventOrdersService.listOrdersForEvent(tenant.id, eventId, {
    reservationId,
  });
  return NextResponse.json(jsonSuccess({ orders: rows }, requestId));
}
