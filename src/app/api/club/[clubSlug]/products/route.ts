import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as productsService from "@/services/products.service";
import { getHttpStatusForProductErrorCode } from "@/services/products.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/products?includeArchived=1
 * Lista prodotti del catalogo. Qualsiasi membership può leggere.
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const includeArchived = request.nextUrl.searchParams.get("includeArchived") === "1";
  const list = await productsService.listProducts(ctx.tenant.id, { activeOnly: !includeArchived });
  return NextResponse.json(jsonSuccess(list, ctx.requestId));
});

/**
 * POST /api/club/[clubSlug]/products
 * Crea un prodotto. Solo owner/admin/manager.
 * Body: { name, category, defaultPriceCents, sortOrder? }
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono gestire il catalogo",
  },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

    const result = await productsService.createProduct(ctx.tenant.id, {
      name: typeof rec.name === "string" ? rec.name : "",
      category: typeof rec.category === "string" ? rec.category : "",
      defaultPriceCents: typeof rec.defaultPriceCents === "number" ? rec.defaultPriceCents : NaN,
      sortOrder: typeof rec.sortOrder === "number" ? rec.sortOrder : undefined,
      description: typeof rec.description === "string" ? rec.description : null,
      volumeLabel: typeof rec.volumeLabel === "string" ? rec.volumeLabel : null,
      notes: typeof rec.notes === "string" ? rec.notes : null,
      packSize:
        typeof rec.packSize === "number"
          ? rec.packSize
          : rec.packSize === null
          ? null
          : undefined,
    }, ctx.userId);

    if (!result.ok) {
      const status = getHttpStatusForProductErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
