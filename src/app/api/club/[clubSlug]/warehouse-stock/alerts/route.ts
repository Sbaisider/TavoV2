import { NextResponse } from "next/server";
import { jsonSuccess } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as warehouseService from "@/services/warehouse.service";

/**
 * GET /api/club/[clubSlug]/warehouse-stock/alerts
 *
 * Lista alert di scorta bassa del tenant (Step 18). Una riga di stock va in
 * alert quando ha `low_threshold` configurata e `available < low_threshold`.
 *
 * Ordinata per gravità DESC (più sotto soglia in cima), poi alfabetico prodotto.
 *
 * Lettura aperta a qualsiasi membro del tenant: vedere gli alert non è una
 * azione di scrittura, e tutto lo staff può avere bisogno di sapere "ci manca
 * Red Bull al Bar1" (cassa, manager, owner).
 *
 * Query param opzionale ?countOnly=1 → ritorna `{ count: number }` invece della
 * lista. Usato dal badge contatore nella sidebar Magazzino.
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  if (request.nextUrl.searchParams.get("countOnly") === "1") {
    const count = await warehouseService.countAlerts(ctx.tenant.id);
    return NextResponse.json(jsonSuccess({ count }, ctx.requestId));
  }

  const alerts = await warehouseService.listAlerts(ctx.tenant.id);
  return NextResponse.json(jsonSuccess(alerts, ctx.requestId));
});
