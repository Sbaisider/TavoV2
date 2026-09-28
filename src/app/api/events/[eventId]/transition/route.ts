import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { SERATA_OPERATIONAL_ROLES } from "@/lib/session";
import * as eventsRepo from "@/repos/events.repo";
import { transitionEventStatus, ERROR_CODES } from "@/services/event.service";
import type { EventStatus } from "@/repos/events.repo";
import { withIdempotency } from "@/lib/idempotency";

const VALID_STATUSES: EventStatus[] = ["draft", "scheduled", "open", "closed", "cancelled"];

/**
 * Idempotenza (H3): con header `Idempotency-Key`, retry della stessa transizione
 * (es. doppio tap su "Apri serata" o retry di rete) restituiscono la prima risposta
 * invece di rieseguire la transizione di stato.
 */
export const POST = withTenantRoute<{ eventId: string }>(
  {
    tenantFrom: "resolver",
    tenantResolver: async (_request, params) =>
      (await eventsRepo.findById(params.eventId))?.tenantId ?? null,
    roles: SERATA_OPERATIONAL_ROLES,
    roleMessage: "Non autorizzato: solo owner o manager possono cambiare lo stato dell'evento",
  },
  async (request, ctx) => {
    const { eventId } = ctx.params;

    const event = await eventsRepo.findById(eventId);
    if (!event) {
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", "Event not found", ctx.requestId),
        { status: 404 }
      );
    }

    let body: { status?: string };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", ctx.requestId),
        { status: 400 }
      );
    }

    const status = body?.status;
    if (typeof status !== "string" || !VALID_STATUSES.includes(status as EventStatus)) {
      return NextResponse.json(
        jsonErrorStructured(
          "BAD_REQUEST",
          "status is required and must be one of: draft, scheduled, open, closed, cancelled",
          ctx.requestId
        ),
        { status: 400 }
      );
    }

    const nextStatus = status as EventStatus;

    // withIdempotency resta nell'handler (non l'opzione del wrapper): la chiave
    // porta bodyForHash ({ eventId, status }).
    return withIdempotency(
      request,
      {
        scope: "events.transition",
        tenantId: ctx.tenant.id,
        userId: ctx.userId,
        requestId: ctx.requestId,
        bodyForHash: { eventId, status: nextStatus },
      },
      async () => {
        const result = await transitionEventStatus(eventId, nextStatus, ctx.userId);

        if (result.ok) {
          return NextResponse.json(jsonSuccess({ ok: true }, ctx.requestId));
        }

        switch (result.code) {
          case ERROR_CODES.EVENT_NOT_FOUND:
            return NextResponse.json(
              jsonErrorStructured("NOT_FOUND", result.error, ctx.requestId),
              { status: 404 }
            );
          case ERROR_CODES.INVALID_TRANSITION:
            return NextResponse.json(
              jsonErrorStructured("INVALID_TRANSITION", result.error, ctx.requestId, result.details),
              { status: 400 }
            );
          case ERROR_CODES.OPEN_EVENT_CONFLICT:
            return NextResponse.json(
              jsonErrorStructured("OPEN_EVENT_CONFLICT", result.error, ctx.requestId, result.details),
              { status: 409 }
            );
          default:
            return NextResponse.json(
              jsonErrorStructured("BAD_REQUEST", result.error, ctx.requestId),
              { status: 400 }
            );
        }
      }
    );
  }
);
