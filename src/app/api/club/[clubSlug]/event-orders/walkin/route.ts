import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardEventInScope } from "@/lib/club-scope-guard";
import * as eventOrdersService from "@/services/event-orders.service";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import { getHttpStatusForAppErrorCode } from "@/lib/cambusa/http-status-for-code";
import { publishSerataSync } from "@/lib/serata-sync-bus";
import { withIdempotency } from "@/lib/idempotency";

/**
 * POST /api/club/[clubSlug]/event-orders/walkin
 * Crea una bozza ordine WALKIN (volatile, senza tavolo/prenotazione).
 * Body: { eventId: string }
 *
 * Idempotenza (H1): se il client invia l'header `Idempotency-Key`, i replay con la
 * stessa chiave restituiscono la prima bozza creata invece di duplicarla (doppio click
 * / retry di rete). Senza header → comportamento storico: ogni chiamata → nuova bozza.
 * Sorgente UI hard-coded a `CAMBUSA_ORDINI_SERATA`. Cleanup bozze non inviate: a chiusura.
 */
export const POST = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId),
      { status: 400 }
    );
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const eventId = typeof rec.eventId === "string" ? rec.eventId.trim() : "";
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "eventId obbligatorio", ctx.requestId),
      { status: 400 }
    );
  }

  // SC2: a LIMITED member cannot create a walk-in order on an out-of-scope event.
  const scopeErr = await guardEventInScope(ctx.membership.scope, ctx.tenant.id, eventId, ctx.requestId);
  if (scopeErr) return scopeErr;

  return withIdempotency(
    request,
    {
      scope: "event-orders.walkin",
      tenantId: ctx.tenant.id,
      userId: ctx.userId,
      requestId: ctx.requestId,
      bodyForHash: { eventId },
    },
    async () => {
      const result = await eventOrdersService.createWalkinDraftOrder({
        tenantId: ctx.tenant.id,
        userId: ctx.userId,
        eventId,
        sourceUi: EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA,
      });

      if (!result.ok) {
        const status = getHttpStatusForAppErrorCode(result.code);
        return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
      }

      // Realtime (D.11): nuova bozza walk-in → compare subito nella lista Ordini serata.
      publishSerataSync(ctx.tenant.id, eventId, ["orders"]);

      return NextResponse.json(jsonSuccess({ orderId: result.orderId }, ctx.requestId));
    }
  );
});
