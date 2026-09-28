import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as menusService from "@/services/menus.service";
import { getHttpStatusForMenuErrorCode } from "@/services/menus.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/menus?includeArchived=1
 * Lista menù del tenant. Letta da qualsiasi membership.
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const includeArchived = request.nextUrl.searchParams.get("includeArchived") === "1";
  const menus = await menusService.listMenus(ctx.tenant.id, { includeArchived });
  return NextResponse.json(jsonSuccess(menus, ctx.requestId));
});

/**
 * POST /api/club/[clubSlug]/menus
 * Body: { name, description? }
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono gestire i menù",
  },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

    const result = await menusService.createMenu(
      ctx.tenant.id,
      {
        name: typeof rec.name === "string" ? rec.name : "",
        description: typeof rec.description === "string" ? rec.description : null,
      },
      ctx.userId
    );
    if (!result.ok) {
      const status = getHttpStatusForMenuErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
