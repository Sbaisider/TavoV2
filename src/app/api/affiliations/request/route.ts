import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonError, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireVerifiedEmail } from "@/lib/policies";
import * as usersRepo from "@/repos/users.repo";
import { createAffiliateRequest } from "@/services/requests.service";

/**
 * POST /api/affiliations/request — request to affiliate a new club (after login).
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
  const {
    clubName,
    city,
    address,
    instagram,
    contactPhone,
    noteFromUser,
  } = body as Record<string, unknown>;
  if (!clubName) {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "clubName richiesto", requestId),
      { status: 400 }
    );
  }
  const result = await createAffiliateRequest(userId, {
    clubName: String(clubName),
    city: city != null ? String(city) : undefined,
    address: address != null ? String(address) : undefined,
    instagram: instagram != null ? String(instagram) : undefined,
    contactPhone: contactPhone != null ? String(contactPhone) : undefined,
    noteFromUser: noteFromUser != null ? String(noteFromUser) : undefined,
  });
  if ("error" in result) {
    return NextResponse.json(
      { ok: false, error: { code: "REQUEST_FAILED", message: result.error }, requestId },
      { status: 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ id: result.id }, requestId));
}
