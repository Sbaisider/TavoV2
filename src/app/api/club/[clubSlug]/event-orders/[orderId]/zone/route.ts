import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardOrderInScope } from "@/lib/club-scope-guard";
import * as eventOrdersService from "@/services/event-orders.service";
import { getHttpStatusForEventOrderErrorCode } from "@/services/event-orders.service";

/**
 * PATCH /api/club/[clubSlug]/event-orders/[orderId]/zone
 * Imposta o cambia la zona dell'ordine BOZZA. Optimistic concurrency.
 * Body: { zoneId: string, expectedVersion: number }
 */
export const PATCH = withTenantRoute<{ clubSlug: string; orderId: string }>(
  {},
  async (request, ctx) => {
    const { orderId } = ctx.params;

    // SC2: a LIMITED member cannot change the zone of an order outside its location scope.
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
    const zoneId = typeof rec.zoneId === "string" ? rec.zoneId.trim() : "";
    const expectedVersion = typeof rec.expectedVersion === "number" ? rec.expectedVersion : NaN;

    if (!zoneId || !Number.isFinite(expectedVersion)) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "zoneId e expectedVersion sono obbligatori", ctx.requestId),
        { status: 400 }
      );
    }

    const result = await eventOrdersService.setOrderZone({
      tenantId: ctx.tenant.id,
      orderId,
      zoneId,
      expectedVersion,
    });

    if (!result.ok) {
      const status = getHttpStatusForEventOrderErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }

    return NextResponse.json(jsonSuccess({ newVersion: result.newVersion }, ctx.requestId));
  }
);
