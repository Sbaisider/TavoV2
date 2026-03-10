import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { register as registerService, AuthError, AuthErrorCode } from "@/services/auth.service";

/**
 * Legacy signup: maps to register (double opt-in). Creates pending signup only; no cookie.
 * Body: displayName, email, password.
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonError("Invalid JSON body", requestId), { status: 400 });
  }
  const { email, password, displayName } = body as Record<string, unknown>;
  if (!email || !password || !displayName) {
    return NextResponse.json(
      jsonError("Email, password and displayName are required", requestId),
      { status: 400 }
    );
  }
  try {
    const result = await registerService({
      displayName: String(displayName),
      email: String(email),
      password: String(password),
    });
    return NextResponse.json(
      jsonSuccess({ message: result.message }, requestId),
      { status: 201 }
    );
  } catch (e) {
    if (e instanceof AuthError && e.code === AuthErrorCode.EMAIL_EXISTS) {
      return NextResponse.json(
        { ok: false, error: e.message, requestId },
        { status: 409 }
      );
    }
    return NextResponse.json(jsonError("Registration failed", requestId), { status: 400 });
  }
}
