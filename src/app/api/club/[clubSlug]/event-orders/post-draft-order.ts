import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { guardEventInScope } from "@/lib/club-scope-guard";
import * as eventOrdersService from "@/services/event-orders.service";
import type { EventOrderSourceUi } from "@/lib/orders/order-source";
import { getHttpStatusForAppErrorCode } from "@/lib/cambusa/http-status-for-code";
import { publishSerataSync } from "@/lib/serata-sync-bus";
import type { TenantRouteContext } from "@/modules/core/tenancy/with-tenant-route";

/**
 * Corpo condiviso di from-serata e from-cambusa (bozza ordine per prenotazione).
 * TS-1.2: sessione, tenant, membership e modulo sono già garantiti da
 * withTenantRoute — qui restano solo parse del body, scope guard e service.
 */
export async function postDraftOrderForSource(
  request: NextRequest,
  ctx: TenantRouteContext,
  sourceUi: EventOrderSourceUi
): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), {
      status: 400,
    });
  }
  const rec =
    body !== null && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const eventId = typeof rec.eventId === "string" ? rec.eventId.trim() : "";
  const reservationId = typeof rec.reservationId === "string" ? rec.reservationId.trim() : "";
  if (!eventId || !reservationId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "eventId e reservationId sono obbligatori", ctx.requestId),
      { status: 400 }
    );
  }

  // SC2: a LIMITED member cannot open/reuse a draft order on an out-of-scope event.
  const scopeErr = await guardEventInScope(
    ctx.membership.scope,
    ctx.tenant.id,
    eventId,
    ctx.requestId
  );
  if (scopeErr) return scopeErr;

  const result = await eventOrdersService.createOrGetDraftOrder({
    tenantId: ctx.tenant.id,
    userId: ctx.userId,
    eventId,
    reservationId,
    sourceUi,
  });

  if (!result.ok) {
    const status = getHttpStatusForAppErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
      status,
    });
  }

  // Realtime (D.11): una bozza appena creata compare nella lista Ordini serata di
  // tutti i client (cameriere/cambusiere). Se la bozza è stata riusata (idempotenza
  // per reservation) la riga c'è già → niente segnale.
  if (!result.reused) {
    publishSerataSync(ctx.tenant.id, eventId, ["orders"]);
  }

  return NextResponse.json(
    jsonSuccess({ orderId: result.orderId, reused: result.reused }, ctx.requestId)
  );
}
