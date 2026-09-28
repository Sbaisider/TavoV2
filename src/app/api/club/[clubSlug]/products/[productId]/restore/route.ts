import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as productsService from "@/services/products.service";
import { getHttpStatusForProductErrorCode } from "@/services/products.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/products/[productId]/restore
 * Ripristina: imposta active=true. Blocca con 409 se esiste già un prodotto attivo
 * con lo stesso nome (rinomina prima di ripristinare).
 */
export const POST = withTenantRoute<{ clubSlug: string; productId: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono ripristinare prodotti",
  },
  async (request, ctx) => {
    const { productId } = ctx.params;

    const result = await productsService.restoreProduct(ctx.tenant.id, productId);
    if (!result.ok) {
      const status = getHttpStatusForProductErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
