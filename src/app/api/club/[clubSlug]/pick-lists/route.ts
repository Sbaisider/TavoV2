import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { withIdempotency } from "@/lib/idempotency";
import * as pickListsService from "@/services/pick-lists.service";
import { getHttpStatusForPickListsErrorCode } from "@/services/pick-lists.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;
const VALID_STATUSES = ["open", "completed", "cancelled"] as const;
const VALID_ORIGINS = ["load", "inventory", "manual"] as const;

/**
 * GET /api/club/[clubSlug]/pick-lists?status=open
 * Distinte di prelievo del tenant, più recenti prima. Qualsiasi membership
 * (il magazziniere le consulta e le spunta).
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const statusParam = new URL(request.url).searchParams.get("status");
  const status = VALID_STATUSES.includes(statusParam as (typeof VALID_STATUSES)[number])
    ? (statusParam as (typeof VALID_STATUSES)[number])
    : undefined;
  const lists = await pickListsService.listPickLists(ctx.tenant.id, { status });
  return NextResponse.json(jsonSuccess(lists, ctx.requestId));
});

/**
 * POST /api/club/[clubSlug]/pick-lists
 * Genera le distinte dai delta standard − giacenza. Body:
 * { zoneId?: string; origin?: "load" | "inventory" | "manual" }
 * Senza zoneId copre tutte le zone con standard (cambusa esclusa).
 * Idempotenza (H3): con header `Idempotency-Key` il retry non rigenera.
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono generare le distinte",
  },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    const rec =
      body !== null && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const zoneId = typeof rec.zoneId === "string" && rec.zoneId.length > 0 ? rec.zoneId : undefined;
    const origin = VALID_ORIGINS.includes(rec.origin as (typeof VALID_ORIGINS)[number])
      ? (rec.origin as (typeof VALID_ORIGINS)[number])
      : "manual";

    return withIdempotency(
      request,
      {
        scope: "pick-lists.generate",
        tenantId: ctx.tenant.id,
        userId: ctx.userId,
        requestId: ctx.requestId,
        bodyForHash: { zoneId: zoneId ?? null, origin },
      },
      async () => {
        const result = await pickListsService.generatePickLists(ctx.tenant.id, {
          zoneId,
          origin,
          actorUserId: ctx.userId,
        });
        if (!result.ok) {
          const status = getHttpStatusForPickListsErrorCode(result.code);
          return NextResponse.json(
            jsonErrorStructured(result.code, result.message, ctx.requestId),
            { status }
          );
        }
        return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
      }
    );
  }
);
