import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as warehouseService from "@/services/warehouse.service";
import { getHttpStatusForWarehouseErrorCode } from "@/services/warehouse.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * PATCH /api/club/[clubSlug]/warehouse-zones/[zoneId]/stock/[productId]
 * Body: { defaultQuantity: number | null }
 * Aggiorna il `default_quantity` (quantità target) per la coppia (zona, prodotto).
 * Passa null per rimuovere il default. La riga stock deve già esistere.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; zoneId: string; productId: string }> }
) {
  const { clubSlug, zoneId, productId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, WRITE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono modificare i default", requestId),
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", requestId), { status: 400 });
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

  let defaultQuantity: number | null;
  if (rec.defaultQuantity === null) {
    defaultQuantity = null;
  } else if (typeof rec.defaultQuantity === "number") {
    defaultQuantity = rec.defaultQuantity;
  } else {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "defaultQuantity deve essere number o null", requestId),
      { status: 400 }
    );
  }

  const result = await warehouseService.setDefaultQuantity(tenant.id, zoneId, productId, defaultQuantity);
  if (!result.ok) {
    const status = getHttpStatusForWarehouseErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
