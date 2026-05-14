import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonError, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireVerifiedEmail } from "@/lib/policies";
import * as usersRepo from "@/repos/users.repo";
import { createAffiliateRequest } from "@/services/requests.service";
import { sendAffiliationRequestReceivedEmail } from "@/lib/mailer";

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

  // Conferma ricezione al richiedente — fire-and-forget, non blocca la response.
  // La richiesta è già committed: un fallimento SMTP non deve far fallire l'endpoint.
  console.log("[affiliations/request] richiesta creata id=", result.id, "user.email=", user?.email, "EMAIL_DEV_OVERRIDE_TO=", process.env.EMAIL_DEV_OVERRIDE_TO);
  if (user?.email) {
    sendAffiliationRequestReceivedEmail({
      to: user.email,
      displayName: user.displayName ?? undefined,
      clubName: String(clubName),
      city: city != null ? String(city) : null,
      address: address != null ? String(address) : null,
    })
      .then((res) => {
        console.log("[affiliations/request] mailer result:", res);
      })
      .catch((err) => {
        console.error("[affiliations/request] sendAffiliationRequestReceivedEmail failed:", err);
      });
  } else {
    console.warn("[affiliations/request] user.email assente — email NON inviata");
  }

  return NextResponse.json(jsonSuccess({ id: result.id }, requestId));
}
