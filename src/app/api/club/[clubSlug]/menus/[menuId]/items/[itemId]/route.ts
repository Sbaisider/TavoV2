import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as menuItemsService from "@/services/menu-items.service";
import { getHttpStatusForMenuItemErrorCode } from "@/services/menu-items.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

type RouteParams = { clubSlug: string; menuId: string; itemId: string };

/** PATCH /api/club/[clubSlug]/menus/[menuId]/items/[itemId] — body: { priceCents?, isVisible? } */
export const PATCH = withTenantRoute<RouteParams>(
  { roles: WRITE_ROLES, roleMessage: "Solo owner/admin/manager" },
  async (request, ctx) => {
    const { itemId } = ctx.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

    const result = await menuItemsService.updateMenuItem(ctx.tenant.id, itemId, {
      priceCents: typeof rec.priceCents === "number" ? rec.priceCents : undefined,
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

/** DELETE = rimuove la voce dal menù (no soft delete: il prodotto resta in catalogo). */
export const DELETE = withTenantRoute<RouteParams>(
  { roles: WRITE_ROLES, roleMessage: "Solo owner/admin/manager" },
  async (request, ctx) => {
    const { itemId } = ctx.params;

    const result = await menuItemsService.removeMenuItem(ctx.tenant.id, itemId);
    if (!result.ok) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: getHttpStatusForMenuItemErrorCode(result.code),
      });
    }
    return NextResponse.json(jsonSuccess({ ok: true }, ctx.requestId));
  }
);
