import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as menusService from "@/services/menus.service";
import { getHttpStatusForMenuErrorCode } from "@/services/menus.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/menus/[menuId]/activate
 * Attiva il menù (disattiva atomicamente gli altri attivi del tenant).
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

  const result = await menusService.activateMenu(tenant.id, menuId, auth.session.uid);
  if (!result.ok) {
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), {
      status: getHttpStatusForMenuErrorCode(result.code),
    });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}

/** DELETE = deattiva senza archiviare. */
export async function DELETE(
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

  const result = await menusService.deactivateMenu(tenant.id, menuId, auth.session.uid);
  if (!result.ok) {
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), {
      status: getHttpStatusForMenuErrorCode(result.code),
    });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}
