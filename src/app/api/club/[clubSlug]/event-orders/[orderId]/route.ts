import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import { guardOrderInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventOrdersService from "@/services/event-orders.service";

/**
 * GET /api/club/[clubSlug]/event-orders/[orderId]
 * Dettaglio ordine con righe (event_order_items) per la UI di edit.
 */
export async function GET(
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

  // SC2: a LIMITED member cannot read an order outside its location scope.
  const scopeErr = await guardOrderInScope(ctx.membership.scope, tenant.id, orderId, requestId);
  if (scopeErr) return scopeErr;

  const data = await eventOrdersService.getOrderWithItems(tenant.id, orderId);
  if (!data) {
    return NextResponse.json(
      jsonErrorStructured("ORDER_NOT_FOUND", "Ordine non trovato", requestId),
      { status: 404 }
    );
  }
  return NextResponse.json(jsonSuccess(data, requestId));
}
