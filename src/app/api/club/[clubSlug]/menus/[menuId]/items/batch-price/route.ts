import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as menuItemsService from "@/services/menu-items.service";
import { getHttpStatusForMenuItemErrorCode } from "@/services/menu-items.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/menus/[menuId]/items/batch-price
 * Body: { updates: Array<{ itemId: string; priceCents: number }> }
 * ME-A — modifica prezzi in blocco delle voci di un menù (atomica).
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
  const rawUpdates = Array.isArray(rec.updates) ? rec.updates : [];
  const updates = rawUpdates.map((u) => {
    const o = u !== null && typeof u === "object" ? (u as Record<string, unknown>) : {};
    return {
      itemId: typeof o.itemId === "string" ? o.itemId : "",
      priceCents: typeof o.priceCents === "number" ? o.priceCents : NaN,
    };
  });

  const result = await menuItemsService.bulkUpdateMenuItemPrices(tenant.id, menuId, updates);
  if (!result.ok) {
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), {
      status: getHttpStatusForMenuItemErrorCode(result.code),
    });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}
