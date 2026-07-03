import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { resolveClubApprover, statusForServiceCode } from "@/lib/club-route";
import { revokeMembership } from "@/services/members.service";

/**
 * POST /api/club/[clubSlug]/operators/[userId]/revoke → disattiva un operatore PIN (approver).
 * Riusa revokeMembership: l'operatore è una membership come le altre.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; userId: string }> }
) {
  const { clubSlug, userId } = await params;
  const resolved = await resolveClubApprover(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { ctx } = resolved;

  const result = await revokeMembership({
    tenantId: ctx.tenant.id,
    targetUserId: userId,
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
