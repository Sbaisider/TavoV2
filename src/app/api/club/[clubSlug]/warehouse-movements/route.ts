import { NextResponse } from "next/server";
import { jsonSuccess } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as stockMovementsService from "@/services/stock-movements.service";
import type { StockMovementType } from "@/db/schema";

/**
 * GET /api/club/[clubSlug]/warehouse-movements
 *
 * Lista i movimenti storici di magazzino per il tenant, ordinati per
 * `created_at DESC` (più recenti in cima), limit 500.
 *
 * Query params (tutti opzionali, AND insieme):
 *   - productId : filtra per prodotto
 *   - zoneId    : filtra per zona (matcha sia from che to)
 *   - type      : LOAD | TRANSFER | ORDER_CONSUMED | ADJUSTMENT
 *   - dateFrom  : YYYY-MM-DD (inclusivo, 00:00:00)
 *   - dateTo    : YYYY-MM-DD (inclusivo, 23:59:59)
 *
 * Lettura aperta a qualsiasi membro del tenant (read-only).
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const sp = request.nextUrl.searchParams;
  const movements = await stockMovementsService.listMovements(ctx.tenant.id, {
    productId: sp.get("productId") ?? undefined,
    zoneId: sp.get("zoneId") ?? undefined,
    type: (sp.get("type") as StockMovementType | null) ?? undefined,
    dateFrom: sp.get("dateFrom") ?? undefined,
    dateTo: sp.get("dateTo") ?? undefined,
  });

  return NextResponse.json(jsonSuccess(movements, ctx.requestId));
});
