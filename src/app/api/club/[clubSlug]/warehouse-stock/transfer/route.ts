import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as warehouseService from "@/services/warehouse.service";
import { getHttpStatusForWarehouseErrorCode } from "@/services/warehouse.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/warehouse-stock/transfer
 *
 * Trasferimento GENERICO di N unità di un prodotto da una zona qualsiasi a un'altra
 * (centrale → zona, zona → zona, zona → centrale per resi). Atomico in transazione DB.
 *
 * Vincoli: stessa sede, A≠B, prodotto non archiviato, disponibilità ≥ N.
 *
 * Body: { fromZoneId: string, toZoneId: string, productId: string, quantity: number (≥ 1) }
 * Solo owner/admin/manager.
 *
 * Per il flusso specifico "centrale → questa zona" (UX semplificata) c'è ancora
 * l'endpoint legacy `POST /warehouse-zones/[zoneId]/transfer`.
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono trasferire stock",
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

    const fromZoneId = typeof rec.fromZoneId === "string" ? rec.fromZoneId : "";
    const toZoneId = typeof rec.toZoneId === "string" ? rec.toZoneId : "";
    const productId = typeof rec.productId === "string" ? rec.productId : "";
    const quantity = typeof rec.quantity === "number" ? rec.quantity : NaN;

    const result = await warehouseService.transferBetweenZones(
      ctx.tenant.id,
      fromZoneId,
      toZoneId,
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
