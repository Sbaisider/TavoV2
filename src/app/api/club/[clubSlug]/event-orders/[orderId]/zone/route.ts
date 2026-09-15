import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import { guardOrderInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventOrdersService from "@/services/event-orders.service";
import { getHttpStatusForEventOrderErrorCode } from "@/services/event-orders.service";

/**
 * PATCH /api/club/[clubSlug]/event-orders/[orderId]/zone
 * Imposta o cambia la zona dell'ordine BOZZA. Optimistic concurrency.
 * Body: { zoneId: string, expectedVersion: number }
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; orderId: string }> }
) {
  const { clubSlug, orderId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId),
      { status: 403 }
    );
  }

  // SC2: a LIMITED member cannot change the zone of an order outside its location scope.
  const scopeErr = await guardOrderInScope(ctx.membership.scope, tenant.id, orderId, requestId);
  if (scopeErr) return scopeErr;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "JSON non valido", requestId),
      { status: 400 }
    );
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const zoneId = typeof rec.zoneId === "string" ? rec.zoneId.trim() : "";
  const expectedVersion = typeof rec.expectedVersion === "number" ? rec.expectedVersion : NaN;

  if (!zoneId || !Number.isFinite(expectedVersion)) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "zoneId e expectedVersion sono obbligatori", requestId),
      { status: 400 }
    );
  }

  const result = await eventOrdersService.setOrderZone({
    tenantId: tenant.id,
    orderId,
    zoneId,
    expectedVersion,
  });

  if (!result.ok) {
    const status = getHttpStatusForEventOrderErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }

  return NextResponse.json(jsonSuccess({ newVersion: result.newVersion }, requestId));
}
