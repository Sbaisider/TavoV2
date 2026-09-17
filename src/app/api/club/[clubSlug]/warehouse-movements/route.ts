import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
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

  const sp = request.nextUrl.searchParams;
  const movements = await stockMovementsService.listMovements(tenant.id, {
    productId: sp.get("productId") ?? undefined,
    zoneId: sp.get("zoneId") ?? undefined,
    type: (sp.get("type") as StockMovementType | null) ?? undefined,
    dateFrom: sp.get("dateFrom") ?? undefined,
    dateTo: sp.get("dateTo") ?? undefined,
  });

  return NextResponse.json(jsonSuccess(movements, requestId));
}
