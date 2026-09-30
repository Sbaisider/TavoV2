import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as pickListsService from "@/services/pick-lists.service";
import { getHttpStatusForPickListsErrorCode } from "@/services/pick-lists.service";

/**
 * GET /api/club/[clubSlug]/pick-lists/[pickListId]
 * Dettaglio distinta con righe (prodotto, richiesto, stato spunta).
 */
export const GET = withTenantRoute<{ clubSlug: string; pickListId: string }>(
  {},
  async (_request, ctx) => {
    const result = await pickListsService.getPickList(ctx.tenant.id, ctx.params.pickListId);
    if (!result.ok) {
      const status = getHttpStatusForPickListsErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status,
      });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
