import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as stockLoadsService from "@/services/stock-loads.service";
import { getHttpStatusForStockLoadErrorCode } from "@/services/stock-loads.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/stock-loads
 * Lista carichi (bolle) del tenant, dal più recente al meno recente.
 * Read accessibile a qualsiasi membership.
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const list = await stockLoadsService.listLoads(ctx.tenant.id);
  return NextResponse.json(jsonSuccess(list, ctx.requestId));
});

/**
 * POST /api/club/[clubSlug]/stock-loads
 * Crea un nuovo carico bolla. Solo owner/admin/manager.
 * Body: { supplierName?, documentRef?, notes?, lines: Array<ExistingProductLine | NewProductLine> }
 * Le righe entrano nel magazzino centrale in transazione atomica.
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono caricare bolle",
  },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

    const payload: stockLoadsService.CreateLoadPayload = {
      supplierName: typeof rec.supplierName === "string" ? rec.supplierName : null,
      documentRef: typeof rec.documentRef === "string" ? rec.documentRef : null,
      notes: typeof rec.notes === "string" ? rec.notes : null,
      aiRequestId: typeof rec.aiRequestId === "string" ? rec.aiRequestId : null,
      lines: Array.isArray(rec.lines)
        ? (rec.lines as Array<stockLoadsService.ExistingProductLine | stockLoadsService.NewProductLine>)
        : [],
    };

    const result = await stockLoadsService.createLoad(ctx.tenant.id, ctx.userId, payload);
    if (!result.ok) {
      const status = getHttpStatusForStockLoadErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
