import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as menusRepo from "@/repos/menus.repo";
import * as menuItemsService from "@/services/menu-items.service";
import { getHttpStatusForMenuItemErrorCode } from "@/services/menu-items.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

type RouteParams = { clubSlug: string; menuId: string };

/**
 * GET /api/club/[clubSlug]/menus/[menuId]/items
 * Lista voci del menù JOINate con dati prodotto. Letto da qualsiasi membership.
 */
export const GET = withTenantRoute<RouteParams>({}, async (request, ctx) => {
  const { menuId } = ctx.params;

  const menu = await menusRepo.getByIdAndTenant(menuId, ctx.tenant.id);
  if (!menu) return NextResponse.json(jsonErrorStructured("MENU_NOT_FOUND", "Menù non trovato", ctx.requestId), { status: 404 });

  const items = await menuItemsService.listMenuItems(menuId);
  return NextResponse.json(jsonSuccess(items, ctx.requestId));
});

/**
 * POST /api/club/[clubSlug]/menus/[menuId]/items
 * Body: { productId, priceCents, isVisible? }
 */
export const POST = withTenantRoute<RouteParams>(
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

    const result = await menuItemsService.addMenuItem(ctx.tenant.id, menuId, {
      productId: typeof rec.productId === "string" ? rec.productId : "",
      priceCents: typeof rec.priceCents === "number" ? rec.priceCents : NaN,
      isVisible: typeof rec.isVisible === "boolean" ? rec.isVisible : undefined,
    });
    if (!result.ok) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: getHttpStatusForMenuItemErrorCode(result.code),
      });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
