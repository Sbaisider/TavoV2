import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as menusService from "@/services/menus.service";
import { getHttpStatusForMenuErrorCode } from "@/services/menus.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

type RouteParams = { clubSlug: string; menuId: string };

/**
 * POST /api/club/[clubSlug]/menus/[menuId]/activate
 * Attiva il menù (disattiva atomicamente gli altri attivi del tenant).
 */
export const POST = withTenantRoute<RouteParams>(
  { roles: WRITE_ROLES, roleMessage: "Solo owner/admin/manager" },
  async (request, ctx) => {
    const { menuId } = ctx.params;

    const result = await menusService.activateMenu(ctx.tenant.id, menuId, ctx.userId);
    if (!result.ok) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: getHttpStatusForMenuErrorCode(result.code),
      });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);

/** DELETE = deattiva senza archiviare. */
export const DELETE = withTenantRoute<RouteParams>(
  { roles: WRITE_ROLES, roleMessage: "Solo owner/admin/manager" },
  async (request, ctx) => {
    const { menuId } = ctx.params;

    const result = await menusService.deactivateMenu(ctx.tenant.id, menuId, ctx.userId);
    if (!result.ok) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: getHttpStatusForMenuErrorCode(result.code),
      });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
