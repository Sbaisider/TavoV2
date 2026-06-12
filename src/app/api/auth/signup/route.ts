import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { checkRateLimit, clientIpFromHeaders, RATE_LIMITS } from "@/lib/rate-limit";
import { register as registerService, AuthError, AuthErrorCode } from "@/services/auth.service";

/**
 * Legacy signup: maps to register (double opt-in). Creates pending signup only; no cookie.
 * Body: displayName, email, password.
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);

  // Stessa chiave del register: i due endpoint condividono il budget anti-spam.
  const rl = checkRateLimit(
    `signup:ip:${clientIpFromHeaders(request.headers)}`,
    RATE_LIMITS.signupPerIp
  );
  if (!rl.allowed) {
    return NextResponse.json(jsonError("Troppe registrazioni, riprova più tardi", requestId), {
      status: 429,
      headers: { "Retry-After": String(rl.retryAfterSeconds) },
    });
  }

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
      // Endpoint legacy: i client che lo usano non passano dai checkbox del form
      // /registrati. Trattiamo l'invocazione come implicitamente consenziente ai
      // Termini (per es. registrazione interna admin / migrazioni). Per l'opt-in
      // marketing default false.
      acceptTerms: true,
      acceptMarketing: false,
    });
    return NextResponse.json(
      jsonSuccess({ status: result.status }, requestId),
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
