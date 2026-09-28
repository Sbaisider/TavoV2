import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { statusForServiceCode } from "@/lib/club-route";
import { createPinOperator } from "@/services/members.service";
import { listOperators } from "@/services/devices.service";

/**
 * GET  /api/club/[clubSlug]/operators → operatori PIN del locale (approver)
 * POST /api/club/[clubSlug]/operators → crea operatore PIN { name, role, pin } (approver)
 */

export const GET = withTenantRoute<{ clubSlug: string }>(
  { approver: true },
  async (_request, ctx) => {
    const operators = await listOperators(ctx.tenant.id);
    return NextResponse.json(jsonSuccess({ operators }, ctx.requestId));
  }
);

export const POST = withTenantRoute<{ clubSlug: string }>(
  { approver: true },
  async (request, ctx) => {
    const body = (await request.json().catch(() => null)) as {
      name?: string;
      role?: string;
      pin?: string;
      scopeType?: "ALL" | "LIMITED";
      scopeLocationIds?: string[];
    } | null;
    if (!body?.name || !body?.role || !body?.pin) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "name, role e pin obbligatori", ctx.requestId),
        { status: 400 }
      );
    }
    // SC5: scope opzionale (default ALL). Il service valida via resolveScopeForWrite
    // (LIMITED richiede locationIds appartenenti al tenant).
    const result = await createPinOperator({
      tenantId: ctx.tenant.id,
      name: body.name,
      role: body.role,
      pin: body.pin,
      actorUserId: ctx.userId,
      actorRole: ctx.membership.role,
      scopeType: body.scopeType,
      scopeLocationIds: body.scopeLocationIds,
    });
    if (!result.ok) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId),
        { status: statusForServiceCode(result.code) }
      );
    }
    return NextResponse.json(jsonSuccess({ userId: result.userId }, ctx.requestId));
  }
);
