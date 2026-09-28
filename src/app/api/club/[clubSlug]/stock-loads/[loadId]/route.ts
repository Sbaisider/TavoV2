import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as stockLoadsService from "@/services/stock-loads.service";
import { getHttpStatusForStockLoadErrorCode } from "@/services/stock-loads.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

type RouteParams = { clubSlug: string; loadId: string };

/**
 * PATCH /api/club/[clubSlug]/stock-loads/[loadId]
 * Aggiorna SOLO i metadati del carico (fornitore, n. bolla, note).
 * Le righe sono immutabili dopo creazione.
 */
export const PATCH = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono modificare carichi",
  },
  async (request, ctx) => {
    const { loadId } = ctx.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

    const payload: stockLoadsService.UpdateLoadPayload = {};
    if (rec.supplierName !== undefined) {
      payload.supplierName = typeof rec.supplierName === "string" ? rec.supplierName : null;
    }
    if (rec.documentRef !== undefined) {
      payload.documentRef = typeof rec.documentRef === "string" ? rec.documentRef : null;
    }
    if (rec.notes !== undefined) {
      payload.notes = typeof rec.notes === "string" ? rec.notes : null;
    }

    const result = await stockLoadsService.updateLoadMetadata(ctx.tenant.id, loadId, payload);
    if (!result.ok) {
      const status = getHttpStatusForStockLoadErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);

/**
 * DELETE /api/club/[clubSlug]/stock-loads/[loadId]
 * Elimina il carico SOLO se la merce caricata è ancora interamente nel magazzino centrale
 * (nessuna unità smistata, nessuna impegnata in ordini). 409 LOAD_NOT_REVERSIBLE altrimenti.
 * In transazione decrementa il centrale + DELETE carico (cascade su righe).
 */
export const DELETE = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono eliminare carichi",
  },
  async (request, ctx) => {
    const { loadId } = ctx.params;

    const result = await stockLoadsService.deleteLoad(ctx.tenant.id, loadId, ctx.userId);
    if (!result.ok) {
      const status = getHttpStatusForStockLoadErrorCode(result.code);
      const details =
        "blockingProductName" in result && result.blockingProductName
          ? { blockingProductName: result.blockingProductName }
          : undefined;
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId, details),
        { status }
      );
    }
    return NextResponse.json(jsonSuccess({ ok: true }, ctx.requestId));
  }
);
