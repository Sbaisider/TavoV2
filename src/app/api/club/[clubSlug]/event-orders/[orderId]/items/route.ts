import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardOrderInScope } from "@/lib/club-scope-guard";
import * as eventOrdersService from "@/services/event-orders.service";
import { getHttpStatusForEventOrderErrorCode } from "@/services/event-orders.service";
import { withIdempotency } from "@/lib/idempotency";

/**
 * POST /api/club/[clubSlug]/event-orders/[orderId]/items
 * Aggiunge una riga all'ordine BOZZA. Snapshot di name/price congelati all'INSERT.
 * Body: { productId: string, quantity: number, notes?: string, expectedVersion: number }
 *
 * Idempotenza (HC1): se il client invia l'header `Idempotency-Key`, i replay con la
 * stessa chiave (retry di rete, doppio tap riga, resubmit del browser) restituiscono
 * la prima riga creata invece di inserirne un duplicato. Senza header → comportamento
 * storico. Vedi src/lib/idempotency.ts.
 */
export const POST = withTenantRoute<{ clubSlug: string; orderId: string }>(
  {},
  async (request, ctx) => {
    const { orderId } = ctx.params;

    // SC2: a LIMITED member cannot add items to an order outside its location scope.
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
    const productId = typeof rec.productId === "string" ? rec.productId.trim() : "";
    const quantity = typeof rec.quantity === "number" ? rec.quantity : NaN;
    const notes = typeof rec.notes === "string" && rec.notes.trim().length > 0 ? rec.notes.trim() : null;
    const expectedVersion = typeof rec.expectedVersion === "number" ? rec.expectedVersion : NaN;

    if (!productId || !Number.isFinite(quantity) || !Number.isFinite(expectedVersion)) {
      return NextResponse.json(
        jsonErrorStructured(
          "BAD_REQUEST",
          "productId, quantity, expectedVersion sono obbligatori",
          ctx.requestId
        ),
        { status: 400 }
      );
    }

    return withIdempotency(
      request,
      {
        scope: "event-orders.items.add",
        tenantId: ctx.tenant.id,
        userId: ctx.userId,
        requestId: ctx.requestId,
        bodyForHash: { orderId, productId, quantity, notes, expectedVersion },
      },
      async () => {
        const result = await eventOrdersService.addOrderItem({
          tenantId: ctx.tenant.id,
          orderId,
          productId,
          quantity,
          notes,
          expectedVersion,
        });

        if (!result.ok) {
          const status = getHttpStatusForEventOrderErrorCode(result.code);
          return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
        }

        return NextResponse.json(
          jsonSuccess(
            { itemId: result.itemId, newVersion: result.newVersion, totalCents: result.totalCents },
            ctx.requestId
          )
        );
      }
    );
  }
);
