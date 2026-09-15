import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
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
export async function POST(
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

  const ctx = await requireTenantRole(tenant.id, auth.session, WRITE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Solo owner, admin o manager possono rettificare lo stock",
        requestId
      ),
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "JSON non valido", requestId),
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
      jsonErrorStructured("BAD_REQUEST", "zoneId è obbligatorio", requestId),
      { status: 400 }
    );
  }
  if (!productId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "productId è obbligatorio", requestId),
      { status: 400 }
    );
  }

  const result = await stockMovementsService.adjustStock(tenant.id, {
    zoneId,
    productId,
    delta,
    reason,
    note,
    actorUserId: auth.session.uid,
  });

  if (!result.ok) {
    const status = getHttpStatusForStockMovementsErrorCode(result.code);
    const details =
      "available" in result && typeof result.available === "number"
        ? { available: result.available }
        : undefined;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId, details),
      { status }
    );
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}
