import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as zoneStandardsService from "@/services/zone-standards.service";
import { getHttpStatusForZoneStandardsErrorCode } from "@/services/zone-standards.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/warehouse-zones/[zoneId]/standards
 * Standard della zona (quante bottiglie deve avere a inizio serata), col
 * prodotto joinato. Lettura per qualsiasi membership.
 */
export const GET = withTenantRoute<{ clubSlug: string; zoneId: string }>(
  {},
  async (_request, ctx) => {
    const result = await zoneStandardsService.listZoneStandards(ctx.tenant.id, ctx.params.zoneId);
    if (!result.ok) {
      const status = getHttpStatusForZoneStandardsErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status,
      });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);

/**
 * PUT /api/club/[clubSlug]/warehouse-zones/[zoneId]/standards
 * Imposta in blocco gli standard della zona. Body:
 * { entries: Array<{ productId: string; standardQty: number | null }> }
 * (standardQty null rimuove lo standard). Solo owner/admin/manager.
 */
export const PUT = withTenantRoute<{ clubSlug: string; zoneId: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono impostare gli standard",
  },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), {
        status: 400,
      });
    }
    const rec =
      body !== null && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const rawEntries = Array.isArray(rec.entries) ? rec.entries : [];
    const entries: zoneStandardsService.StandardEntry[] = rawEntries.map((e) => {
      const entry =
        e !== null && typeof e === "object" ? (e as Record<string, unknown>) : {};
      return {
        productId: typeof entry.productId === "string" ? entry.productId : "",
        standardQty:
          entry.standardQty === null
            ? null
            : typeof entry.standardQty === "number"
              ? entry.standardQty
              : NaN,
      };
    });

    const aiRequestId = typeof rec.aiRequestId === "string" ? rec.aiRequestId : null;
    const result = await zoneStandardsService.setZoneStandards(
      ctx.tenant.id,
      ctx.params.zoneId,
      entries,
      { aiRequestId, actorUserId: ctx.userId }
    );
    if (!result.ok) {
      const status = getHttpStatusForZoneStandardsErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
        status,
      });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
