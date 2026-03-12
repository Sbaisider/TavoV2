import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireVerifiedEmail } from "@/lib/policies";
import * as usersRepo from "@/repos/users.repo";
import { createJoinRequest } from "@/services/requests.service";
import { findBySlug } from "@/repos/tenants.repo";

/**
 * POST /api/clubs/join — request to join an existing club (after login).
 * Requires auth + verified email.
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const userId = auth.session.userId;
  const user = await usersRepo.findById(auth.session.uid);
  const policy = requireVerifiedEmail({
    session: auth.session,
    emailVerified: Boolean(user?.emailVerifiedAt),
  });
  if (!policy.allowed) {
    return NextResponse.json(
      jsonErrorStructured("EMAIL_NOT_VERIFIED", policy.reason, requestId),
      { status: 403 }
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Corpo JSON non valido", requestId),
      { status: 400 }
    );
  }
  const { inviteCode, clubSlug, targetTenantId, requestedRole } = body as Record<string, unknown>;
  let resolvedTenantId: string | null = null;
  if (targetTenantId && typeof targetTenantId === "string") {
    resolvedTenantId = targetTenantId;
  } else if (clubSlug && typeof clubSlug === "string") {
    const tenant = await findBySlug(clubSlug);
    if (tenant && tenant.type === "club") resolvedTenantId = tenant.id;
  }
  // inviteCode: placeholder for future invite-link resolution
  if (!resolvedTenantId && inviteCode && typeof inviteCode === "string") {
    // TODO: resolve inviteCode to tenantId when invite table exists
    return NextResponse.json(
      jsonErrorStructured("NOT_IMPLEMENTED", "inviteCode non ancora supportato", requestId),
      { status: 501 }
    );
  }
  if (!resolvedTenantId) {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Fornisci clubSlug o targetTenantId", requestId),
      { status: 400 }
    );
  }
  const role = requestedRole != null ? String(requestedRole) : "staff";
  const result = await createJoinRequest(userId, {
    targetTenantId: resolvedTenantId,
    requestedRole: role,
  });
  if ("error" in result) {
    return NextResponse.json(
      { ok: false, error: { code: "REQUEST_FAILED", message: result.error }, requestId },
      { status: 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ id: result.id }, requestId));
}
