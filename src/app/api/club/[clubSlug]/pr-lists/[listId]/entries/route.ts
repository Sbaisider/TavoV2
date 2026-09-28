import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { addGuestEntryAsStaff, listEntriesForList } from "@/services/pr.service";

/**
 * GET  /api/club/[clubSlug]/pr-lists/[listId]/entries → entries della lista (ogni membro)
 * POST /api/club/[clubSlug]/pr-lists/[listId]/entries → aggiunge ospite { guestName, pax } (approver),
 *      nasce APPROVED con codice ingresso pronto.
 */

type RouteParams = { clubSlug: string; listId: string };

export const GET = withTenantRoute<RouteParams>({}, async (request, ctx) => {
  const { listId } = ctx.params;

  const entries = await listEntriesForList(ctx.tenant.id, listId);
  if ("error" in entries) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", entries.error, ctx.requestId), {
      status: 404,
    });
  }
  return NextResponse.json(jsonSuccess({ entries }, ctx.requestId));
});

export const POST = withTenantRoute<RouteParams>(
  {
    approver: true,
    roleMessage: "Solo owner, admin o manager possono aggiungere ospiti",
  },
  async (request, ctx) => {
    const { listId } = ctx.params;

    const body = (await request.json().catch(() => null)) as {
      guestName?: string;
      pax?: number;
    } | null;
    if (!body?.guestName || body?.pax == null) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "guestName e pax obbligatori", ctx.requestId),
        { status: 400 }
      );
    }

    const result = await addGuestEntryAsStaff(ctx.userId, {
      tenantId: ctx.tenant.id,
      prListId: listId,
      guestName: body.guestName,
      pax: body.pax,
    });
    if ("error" in result) {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", result.error, ctx.requestId), {
        status: 400,
      });
    }
    return NextResponse.json(jsonSuccess(result, ctx.requestId));
  }
);
