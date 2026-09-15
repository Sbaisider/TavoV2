import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as menusRepo from "@/repos/menus.repo";
import * as menuItemsService from "@/services/menu-items.service";
import { getHttpStatusForMenuItemErrorCode } from "@/services/menu-items.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/menus/[menuId]/items
 * Lista voci del menù JOINate con dati prodotto. Letto da qualsiasi membership.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; menuId: string }> }
) {
  const { clubSlug, menuId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso negato", requestId), { status: 403 });

  const menu = await menusRepo.getByIdAndTenant(menuId, tenant.id);
  if (!menu) return NextResponse.json(jsonErrorStructured("MENU_NOT_FOUND", "Menù non trovato", requestId), { status: 404 });

  const items = await menuItemsService.listMenuItems(menuId);
  return NextResponse.json(jsonSuccess(items, requestId));
}

/**
 * POST /api/club/[clubSlug]/menus/[menuId]/items
 * Body: { productId, priceCents, isVisible? }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; menuId: string }> }
) {
  const { clubSlug, menuId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  const ctx = await requireTenantRole(tenant.id, auth.session, WRITE_ROLES);
  if (!ctx) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Solo owner/admin/manager", requestId), { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", requestId), { status: 400 });
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

  const result = await menuItemsService.addMenuItem(tenant.id, menuId, {
    productId: typeof rec.productId === "string" ? rec.productId : "",
    priceCents: typeof rec.priceCents === "number" ? rec.priceCents : NaN,
    isVisible: typeof rec.isVisible === "boolean" ? rec.isVisible : undefined,
  });
  if (!result.ok) {
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), {
      status: getHttpStatusForMenuItemErrorCode(result.code),
    });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}
