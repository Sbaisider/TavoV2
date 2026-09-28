import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as stockMovementsService from "@/services/stock-movements.service";
import { getHttpStatusForStockMovementsErrorCode } from "@/services/stock-movements.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/warehouse-stock/adjust
 *
 * Rettifica manuale dello stock (Step 17): scrive un movimento ADJUSTMENT +
 * aggiorna `warehouse_stock.quantity` atomicamente in transazione.
 *
 * Body: {
 *   zoneId: string,
 *   productId: string,
 *   delta: number (intero ≠ 0, |delta| ≤ 1_000_000),
 *   reason: "ROTTURA" | "INVENTARIO" | "OMAGGIO" | "ERRORE_CARICO" | "ALTRO",
 *   note?: string (max 1000 char)
 * }
 *
 * Solo owner/admin/manager.
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono rettificare lo stock",
  },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId),
        { status: 400 }
      );
    }
    const rec =
      body !== null && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};

    const zoneId = typeof rec.zoneId === "string" ? rec.zoneId : "";
    const productId = typeof rec.productId === "string" ? rec.productId : "";
    const delta = typeof rec.delta === "number" ? rec.delta : NaN;
    const reason = typeof rec.reason === "string" ? rec.reason : "";
    const note = typeof rec.note === "string" ? rec.note : null;

    if (!zoneId) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "zoneId è obbligatorio", ctx.requestId),
        { status: 400 }
      );
    }
    if (!productId) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "productId è obbligatorio", ctx.requestId),
        { status: 400 }
      );
    }

    const result = await stockMovementsService.adjustStock(ctx.tenant.id, {
      zoneId,
      productId,
      delta,
      reason,
      note,
      actorUserId: ctx.userId,
    });

    if (!result.ok) {
      const status = getHttpStatusForStockMovementsErrorCode(result.code);
      const details =
        "available" in result && typeof result.available === "number"
          ? { available: result.available }
          : undefined;
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId, details),
        { status }
      );
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
