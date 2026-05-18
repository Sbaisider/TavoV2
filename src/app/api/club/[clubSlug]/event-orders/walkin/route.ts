import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventOrdersService from "@/services/event-orders.service";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import { getHttpStatusForAppErrorCode } from "@/lib/cambusa/http-status-for-code";

/**
 * POST /api/club/[clubSlug]/event-orders/walkin
 * Crea una bozza ordine WALKIN (volatile, senza tavolo/prenotazione).
 * Body: { eventId: string }
 *
 * Niente idempotenza: ogni chiamata → nuova bozza. Sorgente UI hard-coded a
 * `CAMBUSA_ORDINI_SERATA` (l'unico punto in cui si creano walk-in oggi).
 * Cleanup bozze walk-in non inviate: a chiusura serata.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId),
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "JSON non valido", requestId),
      { status: 400 }
    );
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const eventId = typeof rec.eventId === "string" ? rec.eventId.trim() : "";
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "eventId obbligatorio", requestId),
      { status: 400 }
    );
  }

  const result = await eventOrdersService.createWalkinDraftOrder({
    tenantId: tenant.id,
    userId: auth.session.uid,
    eventId,
    sourceUi: EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA,
  });

  if (!result.ok) {
    const status = getHttpStatusForAppErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }

  return NextResponse.json(jsonSuccess({ orderId: result.orderId }, requestId));
}
