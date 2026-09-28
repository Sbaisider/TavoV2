import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardOrderInScope } from "@/lib/club-scope-guard";
import * as eventOrdersService from "@/services/event-orders.service";
import { getHttpStatusForEventOrderErrorCode } from "@/services/event-orders.service";
import { publishSerataSync } from "@/lib/serata-sync-bus";

/**
 * POST /api/club/[clubSlug]/event-orders/[orderId]/cancel
 * BOZZA|INVIATO|LETTO → ANNULLATO. Motivo obbligatorio (max 500 char).
 * Se status era INVIATO o LETTO → reserved restore (qty_reserved -= N).
 * Se status era BOZZA → solo cambio stato.
 * Body: { expectedVersion: number, reason: string }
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
    const reason = typeof rec.reason === "string" ? rec.reason : "";
    if (!Number.isFinite(expectedVersion)) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "expectedVersion è obbligatorio", ctx.requestId),
        { status: 400 }
      );
    }

    const result = await eventOrdersService.cancelOrder({
      tenantId: ctx.tenant.id,
      orderId,
      expectedVersion,
      actorUserId: ctx.userId,
      reason,
    });

    if (!result.ok) {
      const status = getHttpStatusForEventOrderErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }

    // Realtime (D.11): → ANNULLATO (o DELETE bozza vuota). La riga sparisce/aggiorna
    // stato live nelle viste Ordini serata e Serate degli altri client.
    publishSerataSync(ctx.tenant.id, result.eventId, ["orders"]);

    return NextResponse.json(jsonSuccess({ newVersion: result.newVersion }, ctx.requestId));
  }
);
