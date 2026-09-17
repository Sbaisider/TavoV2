import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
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
        "Solo owner, admin o manager possono trasferire stock",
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

  const fromZoneId = typeof rec.fromZoneId === "string" ? rec.fromZoneId : "";
  const toZoneId = typeof rec.toZoneId === "string" ? rec.toZoneId : "";
  const productId = typeof rec.productId === "string" ? rec.productId : "";
  const quantity = typeof rec.quantity === "number" ? rec.quantity : NaN;

  const result = await warehouseService.transferBetweenZones(
    tenant.id,
    fromZoneId,
    toZoneId,
    productId,
    quantity,
    auth.session.uid
  );
  if (!result.ok) {
    const status = getHttpStatusForWarehouseErrorCode(result.code);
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
