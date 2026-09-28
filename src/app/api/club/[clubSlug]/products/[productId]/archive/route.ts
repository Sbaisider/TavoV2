import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as productsService from "@/services/products.service";
import { getHttpStatusForProductErrorCode } from "@/services/products.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/products/[productId]/archive
 * Soft archive: imposta active=false. Idempotente (chiamare su già archiviato → no-op, 200).
 */
export const POST = withTenantRoute<{ clubSlug: string; productId: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono archiviare prodotti",
  },
  async (request, ctx) => {
    const { productId } = ctx.params;

    const result = await productsService.archiveProduct(ctx.tenant.id, productId, ctx.userId);
    if (!result.ok) {
      const status = getHttpStatusForProductErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
