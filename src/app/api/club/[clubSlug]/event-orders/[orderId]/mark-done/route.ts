import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import { guardOrderInScope } from "@/lib/club-scope-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventOrdersService from "@/services/event-orders.service";
import { getHttpStatusForEventOrderErrorCode } from "@/services/event-orders.service";
import { publishSerataSync } from "@/lib/serata-sync-bus";
import { withIdempotency } from "@/lib/idempotency";

/**
 * POST /api/club/[clubSlug]/event-orders/[orderId]/mark-done
 * INVIATO|LETTO → TERMINATO. Consumo fisico stock atomico:
 * per ogni riga: quantity -= N AND qty_reserved -= N sulla zona dell'ordine.
 * Body: { expectedVersion: number }
 *
 * Idempotenza (HC2): con header `Idempotency-Key`, i replay con la stessa chiave
 * (doppio tap, retry dopo risposta persa) restituiscono il primo esito invece di un
 * 409 fuorviante. Il consumo stock e il broadcast SSE avvengono una sola volta.
 * Senza header → comportamento storico. Vedi src/lib/idempotency.ts.
 */
export async function POST(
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

  // SC2: a LIMITED member cannot act on an order outside its location scope.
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
  const expectedVersion = typeof rec.expectedVersion === "number" ? rec.expectedVersion : NaN;
  if (!Number.isFinite(expectedVersion)) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "expectedVersion è obbligatorio", requestId),
      { status: 400 }
    );
  }

  return withIdempotency(
    request,
    {
      scope: "event-orders.mark-done",
      tenantId: tenant.id,
      userId: auth.session.uid,
      requestId,
      bodyForHash: { orderId, expectedVersion },
    },
    async () => {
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

      // Realtime (D.11): → TERMINATO. L'ordine esce dalla lavorazione live degli altri client.
      publishSerataSync(tenant.id, result.eventId, ["orders"]);

      return NextResponse.json(jsonSuccess({ newVersion: result.newVersion }, requestId));
    }
  );
}
