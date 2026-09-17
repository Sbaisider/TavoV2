import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as warehouseService from "@/services/warehouse.service";
import { getHttpStatusForWarehouseErrorCode } from "@/services/warehouse.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/warehouse-zones/[zoneId]
 * Dettaglio zona + lista stock (prodotti presenti con quantità/qty_reserved/default).
 * Funziona anche per il magazzino centrale (zoneId = main warehouse id).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; zoneId: string }> }
) {
  const { clubSlug, zoneId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), { status: 403 });
  }

  const result = await warehouseService.getZoneWithStock(tenant.id, zoneId);
  if (!result.ok) {
    const status = getHttpStatusForWarehouseErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}

/**
 * PATCH /api/club/[clubSlug]/warehouse-zones/[zoneId]
 * Aggiorna nome / activeForOrders / sortOrder. Il magazzino centrale è immutabile.
 * Body parziale: { name?, activeForOrders?, sortOrder? }. Solo owner/admin/manager.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; zoneId: string }> }
) {
  const { clubSlug, zoneId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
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
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono modificare zone", requestId),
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

  const patch: warehouseService.UpdateZonePayload = {};
  if (rec.name !== undefined) patch.name = typeof rec.name === "string" ? rec.name : "";
  if (rec.activeForOrders !== undefined) {
    patch.activeForOrders = typeof rec.activeForOrders === "boolean" ? rec.activeForOrders : Boolean(rec.activeForOrders);
  }
  if (rec.sortOrder !== undefined) {
    patch.sortOrder = typeof rec.sortOrder === "number" ? rec.sortOrder : NaN;
  }

  const result = await warehouseService.updateZone(tenant.id, zoneId, patch);
  if (!result.ok) {
    const status = getHttpStatusForWarehouseErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}

/**
 * DELETE /api/club/[clubSlug]/warehouse-zones/[zoneId]
 * Elimina una zona fisica. Solo owner/admin/manager. Vietato sul magazzino centrale.
 * 409 ZONE_NOT_EMPTY se la zona contiene ancora prodotti.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; zoneId: string }> }
) {
  const { clubSlug, zoneId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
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
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono eliminare zone", requestId),
      { status: 403 }
    );
  }

  const result = await warehouseService.deleteZone(tenant.id, zoneId);
  if (!result.ok) {
    const status = getHttpStatusForWarehouseErrorCode(result.code);
    const details = "productCount" in result ? { productCount: result.productCount } : undefined;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId, details),
      { status }
    );
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
