import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as menusService from "@/services/menus.service";
import { getHttpStatusForMenuErrorCode } from "@/services/menus.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/** PATCH /api/club/[clubSlug]/menus/[menuId] — body: { name?, description? } */
export async function PATCH(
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
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager", requestId),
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

  const result = await menusService.updateMenu(tenant.id, menuId, {
    name: typeof rec.name === "string" ? rec.name : undefined,
    description:
      rec.description === null
        ? null
        : typeof rec.description === "string"
        ? rec.description
        : undefined,
  });
  if (!result.ok) {
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), {
      status: getHttpStatusForMenuErrorCode(result.code),
    });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}

/** DELETE = archive (soft). Per archiviare un attivo, prima disattivalo. */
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

  const result = await menusService.archiveMenu(tenant.id, menuId, auth.session.uid);
  if (!result.ok) {
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), {
      status: getHttpStatusForMenuErrorCode(result.code),
    });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}
