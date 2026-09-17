import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as menuItemsService from "@/services/menu-items.service";
import { getHttpStatusForMenuItemErrorCode } from "@/services/menu-items.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/** PATCH /api/club/[clubSlug]/menus/[menuId]/items/[itemId] — body: { priceCents?, isVisible? } */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; menuId: string; itemId: string }> }
) {
  const { clubSlug, itemId } = await params;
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

  const result = await menuItemsService.updateMenuItem(tenant.id, itemId, {
    priceCents: typeof rec.priceCents === "number" ? rec.priceCents : undefined,
    isVisible: typeof rec.isVisible === "boolean" ? rec.isVisible : undefined,
  });
  if (!result.ok) {
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), {
      status: getHttpStatusForMenuItemErrorCode(result.code),
    });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}

/** DELETE = rimuove la voce dal menù (no soft delete: il prodotto resta in catalogo). */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; menuId: string; itemId: string }> }
) {
  const { clubSlug, itemId } = await params;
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

  const result = await menuItemsService.removeMenuItem(tenant.id, itemId);
  if (!result.ok) {
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), {
      status: getHttpStatusForMenuItemErrorCode(result.code),
    });
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
