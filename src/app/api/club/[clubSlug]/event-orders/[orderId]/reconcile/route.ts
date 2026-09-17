import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import { guardOrderInScope } from "@/lib/club-scope-guard";
import { SERATA_OPERATIONAL_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventOrdersService from "@/services/event-orders.service";
import { getHttpStatusForEventOrderErrorCode } from "@/services/event-orders.service";
import { publishSerataSync } from "@/lib/serata-sync-bus";

/**
 * POST /api/club/[clubSlug]/event-orders/[orderId]/reconcile
 *
 * Riconciliazione di un ordine rimasto "in lavorazione" (INVIATO|LETTO) su una
 * serata GIÀ CHIUSA — il caso "ho chiuso la serata dimenticando di segnare un
 * ordine come terminato". Non passa dal flusso operativo normale (che esige serata
 * aperta e non è più disponibile a serata chiusa). Riservato a owner/manager.
 *
 * Body: { action: "terminate" | "cancel", reason?: string }
 *   - terminate → TERMINATO: scarico fisico dello stock, l'ordine entra nell'incasso.
 *   - cancel    → ANNULLATO: rilascia la riserva stock (mai scalata). Motivo obbligatorio.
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

  // Riconciliazione = correzione amministrativa: solo owner/manager.
  if (!(SERATA_OPERATIONAL_ROLES as readonly string[]).includes(ctx.membership.role)) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner e manager possono riconciliare gli ordini", requestId),
      { status: 403 }
    );
  }

  // SC2: un membro LIMITED non può agire su un ordine fuori dal suo scope.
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
  const action = rec.action;
  if (action !== "terminate" && action !== "cancel") {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "action deve essere 'terminate' o 'cancel'", requestId),
      { status: 400 }
    );
  }
  const reason = typeof rec.reason === "string" ? rec.reason : "";

  const result =
    action === "terminate"
      ? await eventOrdersService.reconcileTerminateClosedOrder({
          tenantId: tenant.id,
          orderId,
          actorUserId: auth.session.uid,
        })
      : await eventOrdersService.reconcileCancelClosedOrder({
          tenantId: tenant.id,
          orderId,
          actorUserId: auth.session.uid,
          reason,
        });

  if (!result.ok) {
    const status = getHttpStatusForEventOrderErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }

  // Best-effort: se qualche client stesse ancora guardando la serata, aggiorna.
  publishSerataSync(tenant.id, result.eventId, ["orders"]);

  return NextResponse.json(jsonSuccess({ newVersion: result.newVersion }, requestId));
}
