import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { resolveClubApprover, statusForServiceCode } from "@/lib/club-route";
import { listMembers, listPendingInvites, inviteMember } from "@/services/members.service";

/**
 * GET  /api/club/[clubSlug]/members → { members, pendingInvites } (approver)
 * POST /api/club/[clubSlug]/members → crea invito { email, role } + invia email (approver)
 */

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const resolved = await resolveClubApprover(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { ctx } = resolved;

  const [members, pendingInvites] = await Promise.all([
    listMembers(ctx.tenant.id),
    listPendingInvites(ctx.tenant.id),
  ]);
  return NextResponse.json(jsonSuccess({ members, pendingInvites }, ctx.requestId));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const resolved = await resolveClubApprover(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { ctx } = resolved;

  const body = (await request.json().catch(() => null)) as {
    email?: string;
    role?: string;
    scopeType?: string;
    scopeLocationIds?: unknown;
  } | null;
  if (!body?.email || !body?.role) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "email e role obbligatori", ctx.requestId),
      { status: 400 }
    );
  }

  const scopeLocationIds = Array.isArray(body.scopeLocationIds)
    ? body.scopeLocationIds.filter((x): x is string => typeof x === "string")
    : undefined;

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const result = await inviteMember({
    tenantId: ctx.tenant.id,
    clubName: ctx.tenant.name,
    email: body.email,
    role: body.role,
    actorUserId: ctx.userId,
    actorRole: ctx.membership.role,
    baseUrl,
    scopeType: body.scopeType === "LIMITED" ? "LIMITED" : "ALL",
    scopeLocationIds,
  });
  if (!result.ok) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, ctx.requestId),
      { status: statusForServiceCode(result.code) }
    );
  }
  return NextResponse.json(
    jsonSuccess(
      { inviteId: result.inviteId, inviteLink: result.inviteLink, emailSent: result.emailSent },
      ctx.requestId
    )
  );
}
