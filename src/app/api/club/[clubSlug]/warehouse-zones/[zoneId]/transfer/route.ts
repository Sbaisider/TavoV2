import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as warehouseService from "@/services/warehouse.service";
import { getHttpStatusForWarehouseErrorCode } from "@/services/warehouse.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

type RouteParams = { clubSlug: string; zoneId: string };

/**
 * POST /api/club/[clubSlug]/warehouse-zones/[zoneId]/transfer
 * Trasferisce N unità di un prodotto dal MAGAZZINO CENTRALE verso questa zona.
 * Atomico in transazione DB. Blocco hard con `INSUFFICIENT_STOCK` se centrale ha
 * meno disponibile (quantity - qty_reserved) di N.
 *
 * Body: { productId: string, quantity: number (≥ 1) }
 * Solo owner/admin/manager.
 */
export const POST = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono smistare stock",
  },
  async (request, ctx) => {
    const { zoneId } = ctx.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

    const productId = typeof rec.productId === "string" ? rec.productId : "";
    const quantity = typeof rec.quantity === "number" ? rec.quantity : NaN;
    if (!productId) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "productId è obbligatorio", ctx.requestId),
        { status: 400 }
      );
    }

    const result = await warehouseService.transferFromMainWarehouse(
      ctx.tenant.id,
      zoneId,
      productId,
      quantity,
      ctx.userId
    );
    if (!result.ok) {
      const status = getHttpStatusForWarehouseErrorCode(result.code);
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
