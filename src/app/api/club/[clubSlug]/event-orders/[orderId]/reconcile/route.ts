import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { guardOrderInScope } from "@/lib/club-scope-guard";
import { SERATA_OPERATIONAL_ROLES } from "@/lib/session";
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
export const POST = withTenantRoute<{ clubSlug: string; orderId: string }>(
  {
    // Riconciliazione = correzione amministrativa: solo owner/manager.
    roles: SERATA_OPERATIONAL_ROLES,
    roleMessage: "Solo owner e manager possono riconciliare gli ordini",
  },
  async (request, ctx) => {
    const { orderId } = ctx.params;

    // SC2: un membro LIMITED non può agire su un ordine fuori dal suo scope.
    const scopeErr = await guardOrderInScope(
      ctx.membership.scope,
      ctx.tenant.id,
      orderId,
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
    const action = rec.action;
    if (action !== "terminate" && action !== "cancel") {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "action deve essere 'terminate' o 'cancel'", ctx.requestId),
        { status: 400 }
      );
    }
    const reason = typeof rec.reason === "string" ? rec.reason : "";

    const result =
      action === "terminate"
        ? await eventOrdersService.reconcileTerminateClosedOrder({
            tenantId: ctx.tenant.id,
            orderId,
            actorUserId: ctx.userId,
          })
        : await eventOrdersService.reconcileCancelClosedOrder({
            tenantId: ctx.tenant.id,
            orderId,
            actorUserId: ctx.userId,
            reason,
          });

    if (!result.ok) {
      const status = getHttpStatusForEventOrderErrorCode(result.code);
      return NextResponse.json(jsonErrorStructured(result.code, result.message, ctx.requestId), { status });
    }

    // Best-effort: se qualche client stesse ancora guardando la serata, aggiorna.
    publishSerataSync(ctx.tenant.id, result.eventId, ["orders"]);

    return NextResponse.json(jsonSuccess({ newVersion: result.newVersion }, ctx.requestId));
  }
);
