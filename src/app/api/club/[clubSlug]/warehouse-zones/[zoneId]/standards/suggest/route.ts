import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as parAdjustService from "@/services/par-adjust.service";
import { getHttpStatusForParAdjustErrorCode } from "@/services/par-adjust.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/warehouse-zones/[zoneId]/standards/suggest
 * Chiede all'AI (task `inventory.par_adjust`) una proposta di nuovi standard
 * per la zona dai consumi reali. Non applica nulla (G-08): la proposta torna
 * al client con l'ai_request_id; l'applicazione passa dalla PUT standards
 * con `aiRequestId`, tracciata in audit.
 */
export const POST = withTenantRoute<{ clubSlug: string; zoneId: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono chiedere suggerimenti AI",
    rateLimit: { scope: "ai-par-adjust", limit: 10, windowMs: 60_000 },
  },
  async (_request, ctx) => {
    const result = await parAdjustService.suggestZoneStandards(ctx.tenant.id, {
      zoneId: ctx.params.zoneId,
      userId: ctx.userId,
      requestId: ctx.requestId,
    });
    if (!result.ok) {
      const status = getHttpStatusForParAdjustErrorCode(result.code);
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId, {
          aiRequestId: result.aiRequestId ?? null,
        }),
        { status }
      );
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
