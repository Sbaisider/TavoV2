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
 * POST /api/club/[clubSlug]/event-orders/[orderId]/send
 * BOZZA → INVIATO con scalo stock atomico (qty_reserved += N per ogni riga).
 * Body: { expectedVersion: number }
 *
 * Idempotenza (HC2): con header `Idempotency-Key`, i replay con la stessa chiave
 * (doppio tap, retry dopo risposta persa) restituiscono il primo esito invece di un
 * 409 VERSION_CONFLICT fuorviante. Lo scalo stock e il broadcast SSE avvengono una
 * sola volta. Senza header → comportamento storico. Vedi src/lib/idempotency.ts.
 *
 * Risposte error notevoli:
 *   - 409 STOCK_INSUFFICIENT: payload include `stockDetail` con prodotto colpevole, requested, available.
 *   - 409 VERSION_CONFLICT: client deve ricaricare.
 *   - 409 ZONE_NOT_SET / EMPTY_ORDER: precondizioni mancanti.
 *   - 409 EVENT_NOT_OPEN: serata chiusa.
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
  // Conferma esplicita di invio oltre budget (tetto morbido). Default false.
  const confirmOverBudget = rec.confirmOverBudget === true;
  if (!Number.isFinite(expectedVersion)) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "expectedVersion è obbligatorio", requestId),
      { status: 400 }
    );
  }

  return withIdempotency(
    request,
    {
      scope: "event-orders.send",
      tenantId: tenant.id,
      userId: auth.session.uid,
      requestId,
      bodyForHash: { orderId, expectedVersion },
    },
    async () => {
      const result = await eventOrdersService.sendOrder({
        tenantId: tenant.id,
        orderId,
        expectedVersion,
        actorUserId: auth.session.uid,
        confirmOverBudget,
      });

      if (!result.ok) {
        const status = getHttpStatusForEventOrderErrorCode(result.code);
        // OVER_BUDGET porta `details` (budgetCents/totalCents/overBudgetCents) per il dialog
        // di conferma; STOCK_INSUFFICIENT porta `stockDetail`.
        const extra: Record<string, unknown> | undefined =
          "stockDetail" in result && result.stockDetail
            ? { stockDetail: result.stockDetail }
            : result.details && typeof result.details === "object"
              ? (result.details as Record<string, unknown>)
              : undefined;
        const payload = extra
          ? jsonErrorStructured(result.code, result.message, requestId, extra)
          : jsonErrorStructured(result.code, result.message, requestId);
        return NextResponse.json(payload, { status });
      }

      // Realtime (D.11): BOZZA → INVIATO. Il cambusiere vede l'ordine comparire/cambiare
      // stato live nella vista Ordini serata; sul lato Serate si aggiornano i badge conteggio.
      publishSerataSync(tenant.id, result.eventId, ["orders"]);

      return NextResponse.json(
        jsonSuccess(
          {
            newVersion: result.newVersion,
            overBudget: result.overBudget,
            overBudgetCents: result.overBudgetCents,
          },
          requestId
        )
      );
    }
  );
}
