import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as menusService from "@/services/menus.service";
import { getHttpStatusForMenuErrorCode } from "@/services/menus.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

type RouteParams = { clubSlug: string; menuId: string };

/** PATCH /api/club/[clubSlug]/menus/[menuId] — body: { name?, description? } */
export const PATCH = withTenantRoute<RouteParams>(
  { roles: WRITE_ROLES, roleMessage: "Solo owner, admin o manager" },
  async (request, ctx) => {
    const { menuId } = ctx.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

    const result = await menusService.updateMenu(ctx.tenant.id, menuId, {
      name: typeof rec.name === "string" ? rec.name : undefined,
      description:
        rec.description === null
          ? null
          : typeof rec.description === "string"
          ? rec.description
          : undefined,
    });
    if (!result.ok) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: getHttpStatusForMenuErrorCode(result.code),
      });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);

/** DELETE = archive (soft). Per archiviare un attivo, prima disattivalo. */
export const DELETE = withTenantRoute<RouteParams>(
  { roles: WRITE_ROLES, roleMessage: "Solo owner/admin/manager" },
  async (request, ctx) => {
    const { menuId } = ctx.params;

    const result = await menusService.archiveMenu(ctx.tenant.id, menuId, ctx.userId);
    if (!result.ok) {
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status: getHttpStatusForMenuErrorCode(result.code),
      });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
