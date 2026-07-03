import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { resolveClubApprover, statusForServiceCode } from "@/lib/club-route";
import { revokePendingInvite } from "@/services/members.service";

/**
 * POST /api/club/[clubSlug]/invites/[inviteId]/revoke → revoca un invito pendente.
 * Approver only; verifica che l'invito appartenga al tenant (no cross-tenant).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; inviteId: string }> }
) {
  const { clubSlug, inviteId } = await params;
  const resolved = await resolveClubApprover(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { ctx } = resolved;

  const result = await revokePendingInvite({
    tenantId: ctx.tenant.id,
    inviteId,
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
