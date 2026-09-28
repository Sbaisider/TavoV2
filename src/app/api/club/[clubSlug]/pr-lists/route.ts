import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as eventsRepo from "@/repos/events.repo";
import { createList, listListsForEvent } from "@/services/pr.service";

/**
 * GET  /api/club/[clubSlug]/pr-lists?eventId=...  → liste della serata con conteggi (ogni membro)
 * POST /api/club/[clubSlug]/pr-lists              → crea lista { eventId, name, visibility } (approver)
 */

export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const eventId = request.nextUrl.searchParams.get("eventId");
  if (!eventId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Parametro eventId obbligatorio", ctx.requestId),
      { status: 400 }
    );
  }
  const lists = await listListsForEvent(ctx.tenant.id, eventId);
  return NextResponse.json(jsonSuccess({ lists }, ctx.requestId));
});

export const POST = withTenantRoute<{ clubSlug: string }>(
  {
    approver: true,
    roleMessage: "Solo owner, admin o manager possono creare liste",
  },
  async (request, ctx) => {
    const body = (await request.json().catch(() => null)) as {
      eventId?: string;
      name?: string;
      visibility?: string;
    } | null;
    if (!body?.eventId || !body?.name) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "eventId e name obbligatori", ctx.requestId),
        { status: 400 }
      );
    }
    const visibility =
      body.visibility === "LINK_ONLY" || body.visibility === "STAFF_ONLY" ? body.visibility : "PUBLIC";

    const event = await eventsRepo.getById(body.eventId);
    if (!event || event.tenantId !== ctx.tenant.id) {
      return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Serata non trovata", ctx.requestId), {
        status: 404,
      });
    }

    const result = await createList(ctx.userId, {
      tenantId: ctx.tenant.id,
      locationId: event.locationId,
      eventId: event.id,
      name: body.name,
      visibility,
    });
    if ("error" in result) {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", result.error, ctx.requestId), {
        status: 400,
      });
    }
    return NextResponse.json(jsonSuccess({ listId: result.id }, ctx.requestId));
  }
);
