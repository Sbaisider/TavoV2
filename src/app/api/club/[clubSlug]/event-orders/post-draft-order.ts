import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import { guardEventInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventOrdersService from "@/services/event-orders.service";
import type { EventOrderSourceUi } from "@/lib/orders/order-source";
import { getHttpStatusForAppErrorCode } from "@/lib/cambusa/http-status-for-code";
import { publishSerataSync } from "@/lib/serata-sync-bus";

export async function postDraftOrderForSource(
  request: NextRequest,
  clubSlug: string,
  sourceUi: EventOrderSourceUi
): Promise<NextResponse> {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", requestId), { status: 400 });
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const eventId = typeof rec.eventId === "string" ? rec.eventId.trim() : "";
  const reservationId = typeof rec.reservationId === "string" ? rec.reservationId.trim() : "";
  if (!eventId || !reservationId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "eventId e reservationId sono obbligatori", requestId),
      { status: 400 }
    );
  }

  // SC2: a LIMITED member cannot open/reuse a draft order on an out-of-scope event.
  const scopeErr = await guardEventInScope(ctx.membership.scope, tenant.id, eventId, requestId);
  if (scopeErr) return scopeErr;

  const result = await eventOrdersService.createOrGetDraftOrder({
    tenantId: tenant.id,
    userId: auth.session.uid,
    eventId,
    reservationId,
    sourceUi,
  });

  if (!result.ok) {
    const status = getHttpStatusForAppErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }

  // Realtime (D.11): una bozza appena creata compare nella lista Ordini serata di
  // tutti i client (cameriere/cambusiere). Se la bozza è stata riusata (idempotenza
  // per reservation) la riga c'è già → niente segnale.
  if (!result.reused) {
    publishSerataSync(tenant.id, eventId, ["orders"]);
  }

  return NextResponse.json(
    jsonSuccess({ orderId: result.orderId, reused: result.reused }, requestId)
  );
}
