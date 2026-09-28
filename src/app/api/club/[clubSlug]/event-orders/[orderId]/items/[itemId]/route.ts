import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardOrderItemInScope } from "@/lib/club-scope-guard";
import * as eventOrdersService from "@/services/event-orders.service";
import { getHttpStatusForEventOrderErrorCode } from "@/services/event-orders.service";

type RouteParams = { clubSlug: string; orderId: string; itemId: string };

/**
 * PATCH /api/club/[clubSlug]/event-orders/[orderId]/items/[itemId]
 * Aggiorna quantity/notes di una riga BOZZA. Optimistic concurrency.
 * Body: { quantity?: number, notes?: string | null, expectedVersion: number }
 *
 * `name_snapshot` e `unit_price_cents_snapshot` sono congelati all'INSERT,
 * non si modificano (decisione 2026-05-17).
 */
export const PATCH = withTenantRoute<RouteParams>({}, async (request, ctx) => {
  const { itemId } = ctx.params;

  // SC2: a LIMITED member cannot mutate an item whose order is outside its location scope.
  const scopeErr = await guardOrderItemInScope(
    ctx.membership.scope,
    ctx.tenant.id,
    itemId,
    ctx.requestId
  );
  if (scopeErr) return scopeErr;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId),
      { status: 400 }
    );
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const expectedVersion = typeof rec.expectedVersion === "number" ? rec.expectedVersion : NaN;
  if (!Number.isFinite(expectedVersion)) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "expectedVersion è obbligatorio", ctx.requestId),
      { status: 400 }
    );
  }

  const patch: { quantity?: number; notes?: string | null } = {};
  if (typeof rec.quantity === "number") patch.quantity = rec.quantity;
  if (rec.notes === null) patch.notes = null;
  else if (typeof rec.notes === "string") patch.notes = rec.notes.trim() || null;

  if (patch.quantity === undefined && patch.notes === undefined) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Nessun campo da aggiornare", ctx.requestId),
      { status: 400 }
    );
  }

  const result = await eventOrdersService.updateOrderItem({
    tenantId: ctx.tenant.id,
    itemId,
    ...patch,
    expectedVersion,
  });

  if (!result.ok) {
    const status = getHttpStatusForEventOrderErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
  }

  return NextResponse.json(
    jsonSuccess({ newVersion: result.newVersion, totalCents: result.totalCents }, ctx.requestId)
  );
});

/**
 * DELETE /api/club/[clubSlug]/event-orders/[orderId]/items/[itemId]
 * Rimuove una riga BOZZA. Optimistic concurrency.
 * Body (JSON): { expectedVersion: number }  ← oppure query `?expectedVersion=...`
 */
export const DELETE = withTenantRoute<RouteParams>({}, async (request, ctx) => {
  const { itemId } = ctx.params;

  // SC2: a LIMITED member cannot mutate an item whose order is outside its location scope.
  const scopeErr = await guardOrderItemInScope(
    ctx.membership.scope,
    ctx.tenant.id,
    itemId,
    ctx.requestId
  );
  if (scopeErr) return scopeErr;

  // expectedVersion può arrivare in body JSON o in query string (DELETE può non avere body).
  let expectedVersion = NaN;
  const queryVer = request.nextUrl.searchParams.get("expectedVersion");
  if (queryVer !== null) {
    expectedVersion = Number(queryVer);
  } else {
    try {
      const body = await request.json();
      if (body && typeof body === "object" && typeof (body as Record<string, unknown>).expectedVersion === "number") {
        expectedVersion = (body as Record<string, number>).expectedVersion;
      }
    } catch {
      // body opzionale per DELETE
    }
  }

  if (!Number.isFinite(expectedVersion)) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "expectedVersion è obbligatorio", ctx.requestId),
      { status: 400 }
    );
  }

  const result = await eventOrdersService.removeOrderItem({
    tenantId: ctx.tenant.id,
    itemId,
    expectedVersion,
  });

  if (!result.ok) {
    const status = getHttpStatusForEventOrderErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
  }

  return NextResponse.json(
    jsonSuccess({ newVersion: result.newVersion, totalCents: result.totalCents }, ctx.requestId)
  );
});
