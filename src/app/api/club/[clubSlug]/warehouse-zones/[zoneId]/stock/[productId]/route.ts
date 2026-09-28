import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as warehouseService from "@/services/warehouse.service";
import { getHttpStatusForWarehouseErrorCode } from "@/services/warehouse.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

type RouteParams = { clubSlug: string; zoneId: string; productId: string };

/**
 * PATCH /api/club/[clubSlug]/warehouse-zones/[zoneId]/stock/[productId]
 *
 * Aggiorna la riga stock per la coppia (zona, prodotto). Accetta uno o entrambi
 * dei campi seguenti (almeno uno deve essere presente):
 *   - defaultQuantity : number | null  → quantità target (post-rifornimento)
 *   - lowThreshold    : number | null  → soglia bassa per alert (Step 18)
 *
 * Pattern PATCH parziale: l'assenza di un campo significa "non toccarlo".
 * Passare null significa "rimuovi il valore" (default/soglia non più impostati).
 *
 * La riga stock deve già esistere. Solo owner/admin/manager.
 */
export const PATCH = withTenantRoute<RouteParams>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono modificare lo stock",
  },
  async (request, ctx) => {
    const { zoneId, productId } = ctx.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId),
        { status: 400 }
      );
    }
    const rec =
      body !== null && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};

    const hasDefault = "defaultQuantity" in rec;
    const hasThreshold = "lowThreshold" in rec;

    if (!hasDefault && !hasThreshold) {
      return NextResponse.json(
        jsonErrorStructured(
          "BAD_REQUEST",
          "Specifica almeno uno tra defaultQuantity e lowThreshold",
          ctx.requestId
        ),
        { status: 400 }
      );
    }

    if (hasDefault) {
      let defaultQuantity: number | null;
      if (rec.defaultQuantity === null) {
        defaultQuantity = null;
      } else if (typeof rec.defaultQuantity === "number") {
        defaultQuantity = rec.defaultQuantity;
      } else {
        return NextResponse.json(
          jsonErrorStructured(
            "BAD_REQUEST",
            "defaultQuantity deve essere number o null",
            ctx.requestId
          ),
          { status: 400 }
        );
      }
      const result = await warehouseService.setDefaultQuantity(
        ctx.tenant.id,
        zoneId,
        productId,
        defaultQuantity
      );
      if (!result.ok) {
        const status = getHttpStatusForWarehouseErrorCode(result.code);
        return NextResponse.json(
          jsonErrorStructured(result.code, result.message, ctx.requestId),
          { status }
        );
      }
    }

    if (hasThreshold) {
      let lowThreshold: number | null;
      if (rec.lowThreshold === null) {
        lowThreshold = null;
      } else if (typeof rec.lowThreshold === "number") {
        lowThreshold = rec.lowThreshold;
      } else {
        return NextResponse.json(
          jsonErrorStructured(
            "BAD_REQUEST",
            "lowThreshold deve essere number o null",
            ctx.requestId
          ),
          { status: 400 }
        );
      }
      const result = await warehouseService.setLowThreshold(
        ctx.tenant.id,
        zoneId,
        productId,
        lowThreshold
      );
      if (!result.ok) {
        const status = getHttpStatusForWarehouseErrorCode(result.code);
        return NextResponse.json(
          jsonErrorStructured(result.code, result.message, ctx.requestId),
          { status }
        );
      }
    }

    return NextResponse.json(jsonSuccess({ ok: true }, ctx.requestId));
  }
);
