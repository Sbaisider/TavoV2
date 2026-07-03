import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { resolveClubApprover, statusForServiceCode } from "@/lib/club-route";
import { resetOperatorPin } from "@/services/members.service";

/**
 * PATCH /api/club/[clubSlug]/operators/[userId]/pin → reset PIN operatore { pin } (approver).
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string; userId: string }> }
) {
  const { clubSlug, userId } = await params;
  const resolved = await resolveClubApprover(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { ctx } = resolved;

  const body = (await request.json().catch(() => null)) as { pin?: string } | null;
  if (!body?.pin) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "pin obbligatorio", ctx.requestId),
      { status: 400 }
    );
  }
  const result = await resetOperatorPin({
    tenantId: ctx.tenant.id,
    targetUserId: userId,
    pin: body.pin,
    actorUserId: ctx.userId,
    actorRole: ctx.membership.role,
  });
  if (!result.ok) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, ctx.requestId),
      { status: statusForServiceCode(result.code) }
    );
  }
  return NextResponse.json(jsonSuccess({ updated: true }, ctx.requestId));
}
