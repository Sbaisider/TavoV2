import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as warehouseService from "@/services/warehouse.service";
import { getHttpStatusForWarehouseErrorCode } from "@/services/warehouse.service";

/**
 * GET /api/club/[clubSlug]/warehouse-main
 * Restituisce il magazzino centrale del tenant + suo stock disponibile.
 * Usato dalla UI "Smistamento" per popolare il dropdown dei prodotti da prelevare.
 * Idempotente: se il magazzino centrale non esiste ancora, lo crea (sub-step Zone).
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const result = await warehouseService.getMainWarehouseStock(ctx.tenant.id);
  if (!result.ok) {
    const status = getHttpStatusForWarehouseErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
});
