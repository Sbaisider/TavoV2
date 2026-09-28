import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as taxonomies from "@/services/product-taxonomies.service";
import { getHttpStatusForTaxonomyErrorCode } from "@/services/product-taxonomies.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

type RouteParams = { clubSlug: string; id: string };

/** PATCH body: { name?, sortOrder? } */
export const PATCH = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono modificare le categorie",
  },
  async (request, ctx) => {
    const { id } = ctx.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

    const patch: Partial<taxonomies.CategoryPayload> = {};
    if (rec.name !== undefined) patch.name = typeof rec.name === "string" ? rec.name : "";
    if (rec.sortOrder !== undefined) patch.sortOrder = typeof rec.sortOrder === "number" ? rec.sortOrder : NaN;

    const result = await taxonomies.updateCategory(ctx.tenant.id, id, patch);
    if (!result.ok) {
      const status = getHttpStatusForTaxonomyErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);

/** DELETE: blocco 409 se la categoria è in uso (prodotti che la usano). */
export const DELETE = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono eliminare categorie",
  },
  async (request, ctx) => {
    const { id } = ctx.params;

    const result = await taxonomies.deleteCategory(ctx.tenant.id, id);
    if (!result.ok) {
      const status = getHttpStatusForTaxonomyErrorCode(result.code);
      const details = "productCount" in result ? { productCount: result.productCount } : undefined;
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId, details), { status });
    }
    return NextResponse.json(jsonSuccess({ ok: true }, ctx.requestId));
  }
);
