import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { statusForServiceCode } from "@/lib/club-route";
import { revokeMembership } from "@/services/members.service";

/**
 * POST /api/club/[clubSlug]/operators/[userId]/revoke → disattiva un operatore PIN (approver).
 * Riusa revokeMembership: l'operatore è una membership come le altre.
 */
export const POST = withTenantRoute<{ clubSlug: string; userId: string }>(
  { approver: true },
  async (request, ctx) => {
    const result = await revokeMembership({
      tenantId: ctx.tenant.id,
      targetUserId: ctx.params.userId,
      actorUserId: ctx.userId,
      actorRole: ctx.membership.role,
    });
    if (!result.ok) {
      return NextResponse.json(
        jsonErrorStructured(result.code, result.message, ctx.requestId),
        { status: statusForServiceCode(result.code) }
      );
    }
    return NextResponse.json(jsonSuccess({ revoked: true }, ctx.requestId));
  }
);
