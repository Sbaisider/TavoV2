import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireVerifiedEmail } from "@/lib/policies";
import * as usersRepo from "@/repos/users.repo";
import { twoFADisable, AuthError, AuthErrorCode } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const user = await usersRepo.findById(auth.session.uid);
  const policy = requireVerifiedEmail({ session: auth.session, emailVerified: Boolean(user?.emailVerifiedAt) });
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
  const { code } = body as { code?: string };
  if (!code || typeof code !== "string") {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Codice richiesto", requestId),
      { status: 400 }
    );
  }
  try {
    await twoFADisable(auth.session.uid, code);
    return NextResponse.json(jsonSuccess({ ok: true }, requestId), { status: 200 });
  } catch (e) {
    if (e instanceof AuthError && e.code === AuthErrorCode.TWO_FACTOR_INVALID) {
      return NextResponse.json(
        jsonErrorStructured(e.code, e.message, requestId),
        { status: 400 }
      );
    }
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
