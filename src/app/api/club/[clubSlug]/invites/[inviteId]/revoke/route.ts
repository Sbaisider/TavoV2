import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { statusForServiceCode } from "@/lib/club-route";
import { revokePendingInvite } from "@/services/members.service";

/**
 * POST /api/club/[clubSlug]/invites/[inviteId]/revoke → revoca un invito pendente.
 * Approver only; verifica che l'invito appartenga al tenant (no cross-tenant).
 */
export const POST = withTenantRoute<{ clubSlug: string; inviteId: string }>(
  { approver: true },
  async (request, ctx) => {
    const result = await revokePendingInvite({
      tenantId: ctx.tenant.id,
      inviteId: ctx.params.inviteId,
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
