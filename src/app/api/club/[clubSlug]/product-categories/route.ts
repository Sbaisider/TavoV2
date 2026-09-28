import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as taxonomies from "@/services/product-taxonomies.service";
import { getHttpStatusForTaxonomyErrorCode } from "@/services/product-taxonomies.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/** GET /api/club/[clubSlug]/product-categories?activeOnly=1 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const activeOnly = request.nextUrl.searchParams.get("activeOnly") === "1";
  const list = await taxonomies.listCategories(ctx.tenant.id, { activeOnly });
  return NextResponse.json(jsonSuccess(list, ctx.requestId));
});

/** POST /api/club/[clubSlug]/product-categories  Body: { name, sortOrder? } */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono gestire le categorie",
  },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

    const result = await taxonomies.createCategory(ctx.tenant.id, {
      name: typeof rec.name === "string" ? rec.name : "",
      sortOrder: typeof rec.sortOrder === "number" ? rec.sortOrder : undefined,
    });
    if (!result.ok) {
      const status = getHttpStatusForTaxonomyErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
