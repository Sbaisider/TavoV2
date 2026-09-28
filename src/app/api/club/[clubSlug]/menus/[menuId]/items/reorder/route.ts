import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as menuItemsService from "@/services/menu-items.service";
import { getHttpStatusForMenuItemErrorCode } from "@/services/menu-items.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/menus/[menuId]/items/reorder
 * Body: { orderedIds: string[] } — permutazione esatta delle voci del menù.
 * ME-B — persiste menu_items.sort_order nell'ordine ricevuto.
 */
export const POST = withTenantRoute<{ clubSlug: string; menuId: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner/admin/manager",
  },
  async (request, ctx) => {
    const { menuId } = ctx.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    const orderedIds = Array.isArray(rec.orderedIds)
      ? rec.orderedIds.filter((x): x is string => typeof x === "string")
      : [];

    const result = await menuItemsService.reorderMenuItems(ctx.tenant.id, menuId, orderedIds);
    if (!result.ok) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: getHttpStatusForMenuItemErrorCode(result.code),
      });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
