import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as warehouseService from "@/services/warehouse.service";
import { getHttpStatusForWarehouseErrorCode } from "@/services/warehouse.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/warehouse-zones?locationId=...
 * Lista zone fisiche del tenant (esclude il magazzino centrale).
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const locationId = request.nextUrl.searchParams.get("locationId") ?? undefined;
  // ?forOrders=1 → filtra solo zone con activeForOrders=1 (usato dal composer ordini).
  const forOrders = request.nextUrl.searchParams.get("forOrders") === "1";
  // ?includeMain=1 → include anche il magazzino centrale nella lista. Usato dal
  // modale Trasferimento generico, che deve poter scegliere centrale come from/to.
  const includeMain = request.nextUrl.searchParams.get("includeMain") === "1";

  // Idempotente: garantisce esistenza del magazzino centrale prima di qualunque uso del modulo
  const ensureRes = await warehouseService.ensureMainWarehouse(ctx.tenant.id);
  if (!ensureRes.ok) {
    const status = getHttpStatusForWarehouseErrorCode(ensureRes.code);
    return NextResponse.json(jsonErrorStructured(ensureRes.code, ensureRes.message, ctx.requestId), { status });
  }

  const zones = await warehouseService.listZones(ctx.tenant.id, {
    locationId,
    activeForOrdersOnly: forOrders,
    includeMainWarehouse: includeMain,
  });
  return NextResponse.json(jsonSuccess(zones, ctx.requestId));
});

/**
 * POST /api/club/[clubSlug]/warehouse-zones
 * Crea una nuova zona fisica per una sede. Solo owner/admin/manager.
 * Body: { locationId, name, activeForOrders?, sortOrder? }
 */
export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono creare zone",
  },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), { status: 400 });
    }
    const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

    const result = await warehouseService.createZone(ctx.tenant.id, {
      locationId: typeof rec.locationId === "string" ? rec.locationId : "",
      name: typeof rec.name === "string" ? rec.name : "",
      activeForOrders: typeof rec.activeForOrders === "boolean" ? rec.activeForOrders : undefined,
      sortOrder: typeof rec.sortOrder === "number" ? rec.sortOrder : undefined,
    });

    if (!result.ok) {
      const status = getHttpStatusForWarehouseErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
