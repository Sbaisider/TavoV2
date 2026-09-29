import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as pickListsService from "@/services/pick-lists.service";
import { getHttpStatusForPickListsErrorCode } from "@/services/pick-lists.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * POST /api/club/[clubSlug]/pick-lists/[pickListId]/items/[itemId]
 * Spunta o salta una riga della distinta. Body:
 * { action: "done" | "skip"; quantity?: number }
 * La spunta registra il TRANSFER centrale→zona nella stessa transazione;
 * riga già lavorata → no-op idempotente (il retry di rete è innocuo).
 */
export const POST = withTenantRoute<{ clubSlug: string; pickListId: string; itemId: string }>(
  {
    roles: WRITE_ROLES,
    roleMessage: "Solo owner, admin o manager possono spuntare le distinte",
  },
  async (request, ctx) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", ctx.requestId), {
        status: 400,
      });
    }
    const rec =
      body !== null && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const action = rec.action === "done" || rec.action === "skip" ? rec.action : null;
    if (!action) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "action deve essere done o skip", ctx.requestId),
        { status: 400 }
      );
    }
    const quantity = typeof rec.quantity === "number" ? rec.quantity : undefined;

    const result = await pickListsService.checkPickListItem(ctx.tenant.id, {
      pickListId: ctx.params.pickListId,
      itemId: ctx.params.itemId,
      action,
      quantity,
      actorUserId: ctx.userId,
    });
    if (!result.ok) {
      const status = getHttpStatusForPickListsErrorCode(result.code);
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId, {
          available: result.available,
        }),
        { status }
      );
    }
    return NextResponse.json(jsonSuccess(result.data, ctx.requestId));
  }
);
