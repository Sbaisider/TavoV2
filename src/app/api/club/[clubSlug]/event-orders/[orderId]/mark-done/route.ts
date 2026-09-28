import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardOrderInScope } from "@/lib/club-scope-guard";
import * as eventOrdersService from "@/services/event-orders.service";
import { getHttpStatusForEventOrderErrorCode } from "@/services/event-orders.service";
import { publishSerataSync } from "@/lib/serata-sync-bus";
import { withIdempotency } from "@/lib/idempotency";

/**
 * POST /api/club/[clubSlug]/event-orders/[orderId]/mark-done
 * INVIATO|LETTO → TERMINATO. Consumo fisico stock atomico:
 * per ogni riga: quantity -= N AND qty_reserved -= N sulla zona dell'ordine.
 * Body: { expectedVersion: number }
 *
 * Idempotenza (HC2): con header `Idempotency-Key`, i replay con la stessa chiave
 * (doppio tap, retry dopo risposta persa) restituiscono il primo esito invece di un
 * 409 fuorviante. Il consumo stock e il broadcast SSE avvengono una sola volta.
 * Senza header → comportamento storico. Vedi src/lib/idempotency.ts.
 */
export const POST = withTenantRoute<{ clubSlug: string; orderId: string }>(
  {},
  async (request, ctx) => {
    const { orderId } = ctx.params;

    // SC2: a LIMITED member cannot act on an order outside its location scope.
    const scopeErr = await guardOrderInScope(
      ctx.membership.scope,
      ctx.tenant.id,
      orderId,
      ctx.requestId
    );
    if (scopeErr) return scopeErr;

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
    const expectedVersion = typeof rec.expectedVersion === "number" ? rec.expectedVersion : NaN;
    if (!Number.isFinite(expectedVersion)) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "expectedVersion è obbligatorio", ctx.requestId),
        { status: 400 }
      );
    }

    return withIdempotency(
      request,
      {
        scope: "event-orders.mark-done",
        tenantId: ctx.tenant.id,
        userId: ctx.userId,
        requestId: ctx.requestId,
        bodyForHash: { orderId, expectedVersion },
      },
      async () => {
        const result = await eventOrdersService.markOrderDone({
          tenantId: ctx.tenant.id,
          orderId,
          expectedVersion,
          actorUserId: ctx.userId,
        });

        if (!result.ok) {
          const status = getHttpStatusForEventOrderErrorCode(result.code);
          return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
        }

        // Realtime (D.11): → TERMINATO. L'ordine esce dalla lavorazione live degli altri client.
        publishSerataSync(ctx.tenant.id, result.eventId, ["orders"]);

        return NextResponse.json(jsonSuccess({ newVersion: result.newVersion }, ctx.requestId));
      }
    );
  }
);
