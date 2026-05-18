import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventOrdersService from "@/services/event-orders.service";
import { getHttpStatusForEventOrderErrorCode } from "@/services/event-orders.service";

/**
 * POST /api/club/[clubSlug]/event-orders/[orderId]/mark-done
 * INVIATO|LETTO → TERMINATO. Consumo fisico stock atomico:
 * per ogni riga: quantity -= N AND qty_reserved -= N sulla zona dell'ordine.
 * Body: { expectedVersion: number }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; orderId: string }> }
) {
  const { clubSlug, orderId } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireAuth(request);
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
  const expectedVersion = typeof rec.expectedVersion === "number" ? rec.expectedVersion : NaN;
  if (!Number.isFinite(expectedVersion)) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "expectedVersion è obbligatorio", requestId),
      { status: 400 }
    );
  }

  const result = await eventOrdersService.markOrderDone({
    tenantId: tenant.id,
    orderId,
    expectedVersion,
    actorUserId: auth.session.uid,
  });

  if (!result.ok) {
    const status = getHttpStatusForEventOrderErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }

  return NextResponse.json(jsonSuccess({ newVersion: result.newVersion }, requestId));
}
