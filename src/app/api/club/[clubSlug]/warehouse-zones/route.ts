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
 * GET /api/club/[clubSlug]/warehouse-zones?locationId=...
 * Lista zone fisiche del tenant (esclude il magazzino centrale).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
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

  const locationId = request.nextUrl.searchParams.get("locationId") ?? undefined;
  // ?forOrders=1 → filtra solo zone con activeForOrders=1 (usato dal composer ordini).
  const forOrders = request.nextUrl.searchParams.get("forOrders") === "1";
  // ?includeMain=1 → include anche il magazzino centrale nella lista. Usato dal
  // modale Trasferimento generico, che deve poter scegliere centrale come from/to.
  const includeMain = request.nextUrl.searchParams.get("includeMain") === "1";

  // Idempotente: garantisce esistenza del magazzino centrale prima di qualunque uso del modulo
  const ensureRes = await warehouseService.ensureMainWarehouse(tenant.id);
  if (!ensureRes.ok) {
    const status = getHttpStatusForWarehouseErrorCode(ensureRes.code);
    return NextResponse.json(jsonErrorStructured(ensureRes.code, ensureRes.message, requestId), { status });
  }

  const zones = await warehouseService.listZones(tenant.id, {
    locationId,
    activeForOrdersOnly: forOrders,
    includeMainWarehouse: includeMain,
  });
  return NextResponse.json(jsonSuccess(zones, requestId));
}

/**
 * POST /api/club/[clubSlug]/warehouse-zones
 * Crea una nuova zona fisica per una sede. Solo owner/admin/manager.
 * Body: { locationId, name, activeForOrders?, sortOrder? }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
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
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono creare zone", requestId),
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

  const result = await warehouseService.createZone(tenant.id, {
    locationId: typeof rec.locationId === "string" ? rec.locationId : "",
    name: typeof rec.name === "string" ? rec.name : "",
    activeForOrders: typeof rec.activeForOrders === "boolean" ? rec.activeForOrders : undefined,
    sortOrder: typeof rec.sortOrder === "number" ? rec.sortOrder : undefined,
  });

  if (!result.ok) {
    const status = getHttpStatusForWarehouseErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}
