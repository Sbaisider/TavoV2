import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { resendVerificationEmail, resendVerificationEmailByEmail, AuthError, AuthErrorCode } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);

  if (auth.session) {
    try {
      const result = await resendVerificationEmail(auth.session.uid);
      return NextResponse.json(
        jsonSuccess({ sent: result.sent, error: result.error }, requestId),
        { status: 200 }
      );
    } catch (e) {
      if (e instanceof AuthError) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId),
          { status: 401 }
        );
      }
      return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
    }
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
  const { email } = body as { email?: string };
  if (!email || typeof email !== "string" || !email.trim()) {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Email richiesta", requestId),
      { status: 400 }
    );
  }
  try {
    const result = await resendVerificationEmailByEmail(email.trim());
    return NextResponse.json(
      jsonSuccess({ sent: result.sent, error: result.error }, requestId),
      { status: 200 }
    );
  } catch {
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
