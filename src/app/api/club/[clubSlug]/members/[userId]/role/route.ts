import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { statusForServiceCode } from "@/lib/club-route";
import { changeMemberRole } from "@/services/members.service";

/**
 * PATCH /api/club/[clubSlug]/members/[userId]/role → cambia ruolo membership { role }.
 * Approver only; anti-escalation + protezione ultimo owner nel service.
 */
export const PATCH = withTenantRoute<{ clubSlug: string; userId: string }>(
  { approver: true },
  async (request, ctx) => {
    const { userId } = ctx.params;

    const body = (await request.json().catch(() => null)) as {
      role?: string;
      scopeType?: string;
      scopeLocationIds?: unknown;
    } | null;
    if (!body?.role) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "role obbligatorio", ctx.requestId),
        { status: 400 }
      );
    }

    // scopeType is only applied when explicitly provided (role-only PATCH leaves scope untouched).
    const scopeType =
      body.scopeType === "LIMITED" ? "LIMITED" : body.scopeType === "ALL" ? "ALL" : undefined;
    const scopeLocationIds = Array.isArray(body.scopeLocationIds)
      ? body.scopeLocationIds.filter((x): x is string => typeof x === "string")
      : undefined;

    const result = await changeMemberRole({
      tenantId: ctx.tenant.id,
      targetUserId: userId,
      newRole: body.role,
      actorUserId: ctx.userId,
      actorRole: ctx.membership.role,
      scopeType,
      scopeLocationIds,
    });
    if (!result.ok) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId),
        { status: statusForServiceCode(result.code) }
      );
    }
    return NextResponse.json(jsonSuccess({ updated: true }, ctx.requestId));
  }
);
