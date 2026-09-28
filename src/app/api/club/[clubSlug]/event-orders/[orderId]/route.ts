import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardOrderInScope } from "@/lib/club-scope-guard";
import * as eventOrdersService from "@/services/event-orders.service";

/**
 * GET /api/club/[clubSlug]/event-orders/[orderId]
 * Dettaglio ordine con righe (event_order_items) per la UI di edit.
 */
export const GET = withTenantRoute<{ clubSlug: string; orderId: string }>(
  {},
  async (request, ctx) => {
    const { orderId } = ctx.params;

    // SC2: a LIMITED member cannot read an order outside its location scope.
    const scopeErr = await guardOrderInScope(
      ctx.membership.scope,
      ctx.tenant.id,
      orderId,
      ctx.requestId
    );
    if (scopeErr) return scopeErr;

    const data = await eventOrdersService.getOrderWithItems(ctx.tenant.id, orderId);
    if (!data) {
      return NextResponse.json(
        jsonErrorStructured("ORDER_NOT_FOUND", "Ordine non trovato", ctx.requestId),
        { status: 404 }
      );
    }
    return NextResponse.json(jsonSuccess(data, ctx.requestId));
  }
);
