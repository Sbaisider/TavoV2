import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as menuItemsService from "@/services/menu-items.service";
import { getHttpStatusForMenuItemErrorCode } from "@/services/menu-items.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/menus/[menuId]/items/batch-price
 * Body: { updates: Array<{ itemId: string; priceCents: number }> }
 * ME-A — modifica prezzi in blocco delle voci di un menù (atomica).
 */
export const POST = withTenantRoute<{ clubSlug: string; menuId: string }>(
  { roles: WRITE_ROLES, roleMessage: "Solo owner/admin/manager" },
  async (request, ctx) => {
    const { menuId } = ctx.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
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

    const result = await menuItemsService.bulkUpdateMenuItemPrices(ctx.tenant.id, menuId, updates);
    if (!result.ok) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: getHttpStatusForMenuItemErrorCode(result.code),
      });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
