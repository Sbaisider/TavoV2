import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import * as usersRepo from "@/repos/users.repo";
import { acceptInvite } from "@/services/invites.service";

/**
 * POST /api/invites/accept — logged-in user accepts invite by token.
 * Body: { token }. Email must match invite and be verified.
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  let body: { token?: string } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Corpo JSON non valido", requestId),
      { status: 400 }
    );
  }
  const token = body.token?.trim();
  if (!token) {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "token richiesto", requestId),
      { status: 400 }
    );
  }
  const user = await usersRepo.findById(auth.session.uid);
  if (!user) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Utente non trovato", requestId),
      { status: 401 }
    );
  }
  const result = await acceptInvite({
    token,
    userId: auth.session.uid,
    userEmail: user.email,
    emailVerified: Boolean(user.emailVerifiedAt),
  });
  if (!result.ok) {
    const status =
      result.code === "INVITE_EXPIRED" || result.code === "INVITE_USED"
        ? 410
        : result.code === "EMAIL_MISMATCH" || result.code === "EMAIL_NOT_VERIFIED"
          ? 403
          : 400;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status }
    );
  }
  return NextResponse.json(
    jsonSuccess({ tenantId: result.tenantId, tenantSlug: result.tenantSlug, role: result.role }, requestId)
  );
}
