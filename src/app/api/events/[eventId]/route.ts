import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { SERATA_OPERATIONAL_ROLES } from "@/lib/session";
import * as eventsRepo from "@/repos/events.repo";
import { deleteEvent, ERROR_CODES } from "@/services/event.service";

const ALLOWED_ROLES = SERATA_OPERATIONAL_ROLES;

export const DELETE = withTenantRoute<{ eventId: string }>(
  {
    tenantFrom: "resolver",
    tenantResolver: async (_request, params) =>
      (await eventsRepo.findById(params.eventId))?.tenantId ?? null,
    roles: ALLOWED_ROLES,
    roleMessage: "Non autorizzato: solo owner o manager possono eliminare una serata",
  },
  async (_request, ctx) => {
    const result = await deleteEvent(ctx.params.eventId, ctx.userId);

    if (result.ok) {
      return NextResponse.json(jsonSuccess({ ok: true }, ctx.requestId));
    }

    switch (result.code) {
      case ERROR_CODES.EVENT_NOT_FOUND:
        return NextResponse.json(
          jsonErrorStructured("NOT_FOUND", result.error, ctx.requestId),
          { status: 404 }
        );
      case ERROR_CODES.DELETE_NOT_ALLOWED:
        return NextResponse.json(
          jsonErrorStructured("DELETE_NOT_ALLOWED", result.error, ctx.requestId),
          { status: 400 }
        );
      default:
        return NextResponse.json(
          jsonErrorStructured("BAD_REQUEST", result.error, ctx.requestId),
          { status: 400 }
        );
    }
  }
);
