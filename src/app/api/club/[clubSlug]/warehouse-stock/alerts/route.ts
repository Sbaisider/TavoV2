import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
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
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId),
      { status: 403 }
    );
  }

  if (request.nextUrl.searchParams.get("countOnly") === "1") {
    const count = await warehouseService.countAlerts(tenant.id);
    return NextResponse.json(jsonSuccess({ count }, requestId));
  }

  const alerts = await warehouseService.listAlerts(tenant.id);
  return NextResponse.json(jsonSuccess(alerts, requestId));
}
