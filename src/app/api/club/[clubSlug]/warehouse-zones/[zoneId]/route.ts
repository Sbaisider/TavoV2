import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as warehouseService from "@/services/warehouse.service";
import { getHttpStatusForWarehouseErrorCode } from "@/services/warehouse.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

type RouteParams = { clubSlug: string; zoneId: string };

/**
 * GET /api/club/[clubSlug]/warehouse-zones/[zoneId]
 * Dettaglio zona + lista stock (prodotti presenti con quantità/qty_reserved/default).
 * Funziona anche per il magazzino centrale (zoneId = main warehouse id).
 */
export const GET = withTenantRoute<RouteParams>({}, async (request, ctx) => {
  const { zoneId } = ctx.params;

  const result = await warehouseService.getZoneWithStock(ctx.tenant.id, zoneId);
  if (!result.ok) {
    const status = getHttpStatusForWarehouseErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
});

/**
 * PATCH /api/club/[clubSlug]/warehouse-zones/[zoneId]
 * Aggiorna nome / activeForOrders / sortOrder. Il magazzino centrale è immutabile.
 * Body parziale: { name?, activeForOrders?, sortOrder? }. Solo owner/admin/manager.
 */
export const PATCH = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono modificare zone",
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

    const patch: warehouseService.UpdateZonePayload = {};
    if (rec.name !== undefined) patch.name = typeof rec.name === "string" ? rec.name : "";
    if (rec.activeForOrders !== undefined) {
      patch.activeForOrders = typeof rec.activeForOrders === "boolean" ? rec.activeForOrders : Boolean(rec.activeForOrders);
    }
    if (rec.sortOrder !== undefined) {
      patch.sortOrder = typeof rec.sortOrder === "number" ? rec.sortOrder : NaN;
    }

    const result = await warehouseService.updateZone(ctx.tenant.id, zoneId, patch);
    if (!result.ok) {
      const status = getHttpStatusForWarehouseErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);

/**
 * DELETE /api/club/[clubSlug]/warehouse-zones/[zoneId]
 * Elimina una zona fisica. Solo owner/admin/manager. Vietato sul magazzino centrale.
 * 409 ZONE_NOT_EMPTY se la zona contiene ancora prodotti.
 */
export const DELETE = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono eliminare zone",
  },
  async (request, ctx) => {
    const { zoneId } = ctx.params;

    const result = await warehouseService.deleteZone(ctx.tenant.id, zoneId);
    if (!result.ok) {
      const status = getHttpStatusForWarehouseErrorCode(result.code);
      const details = "productCount" in result ? { productCount: result.productCount } : undefined;
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId, details),
        { status }
      );
    }
    return NextResponse.json(jsonSuccess({ ok: true }, ctx.requestId));
  }
);
