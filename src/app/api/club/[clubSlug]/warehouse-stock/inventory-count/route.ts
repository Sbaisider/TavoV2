import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { withIdempotency } from "@/lib/idempotency";
import * as inventoryCountService from "@/services/inventory-count.service";
import { getHttpStatusForInventoryCountErrorCode } from "@/services/inventory-count.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/warehouse-stock/inventory-count?zoneId=…
 * Foglio di conta della zona (una riga per prodotto presente).
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const zoneId = new URL(request.url).searchParams.get("zoneId");
  if (!zoneId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "zoneId è obbligatorio", ctx.requestId),
      { status: 400 }
    );
  }
  const result = await inventoryCountService.getCountSheet(ctx.tenant.id, zoneId);
  if (!result.ok) {
    const status = getHttpStatusForInventoryCountErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), {
      status,
    });
  }
  return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
});

/**
 * POST /api/club/[clubSlug]/warehouse-stock/inventory-count
 * Applica la conta: body { zoneId, counts: [{ productId, countedQty }], note? }.
 * Gli scostamenti diventano rettifiche INVENTARIO in un'unica transazione.
 * Idempotenza (H3): con header `Idempotency-Key` il retry non riapplica.
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono confermare l'inventario",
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
    const zoneId = typeof rec.zoneId === "string" ? rec.zoneId : "";
    const rawCounts = Array.isArray(rec.counts) ? rec.counts : [];
    const counts: inventoryCountService.CountEntry[] = rawCounts.map((c) => {
      const entry = c !== null && typeof c === "object" ? (c as Record<string, unknown>) : {};
      return {
        productId: typeof entry.productId === "string" ? entry.productId : "",
        countedQty: typeof entry.countedQty === "number" ? entry.countedQty : NaN,
      };
    });
    const note = typeof rec.note === "string" ? rec.note : null;

    return withIdempotency(
      request,
      {
        scope: "warehouse.inventory-count",
        tenantId: ctx.tenant.id,
        userId: ctx.userId,
        requestId: ctx.requestId,
        bodyForHash: { zoneId, counts },
      },
      async () => {
        const result = await inventoryCountService.applyInventoryCount(ctx.tenant.id, {
          zoneId,
          counts,
          note,
          actorUserId: ctx.userId,
        });
        if (!result.ok) {
          const status = getHttpStatusForInventoryCountErrorCode(result.code);
          return NextResponse.json(
            jsonErrorStructured(result.code, result.message, ctx.requestId, {
              conflicts: result.conflicts,
            }),
            { status }
          );
        }
        return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
      }
    );
  }
);
