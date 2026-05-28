import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getCookieName, getCookieOptions } from "@/lib/auth";
import { login as loginService, recordLogin, AuthError, AuthErrorCode } from "@/services/auth.service";
// SOFT_LAUNCH: rate limit
import { rateLimit, getClientIp } from "@/lib/rate-limit";

function readContext(request: NextRequest): { ipAddress: string | null; userAgent: string | null } {
  const xfwd = request.headers.get("x-forwarded-for");
  const ipAddress = xfwd ? xfwd.split(",")[0]?.trim() ?? null : request.headers.get("x-real-ip");
  const userAgent = request.headers.get("user-agent");
  return { ipAddress, userAgent };
}

const bodySchema = z.object({
  email: z.string().email("Email non valida").transform((s) => s.trim().toLowerCase()),
  password: z.string().min(1, "Password richiesta"),
  rememberMe: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);

  // SOFT_LAUNCH: rate limit per IP — 5 tentativi/min. Anti spray attack:
  // il lockout per-account esistente non basta perché un attaccante prova
  // 1000 email diverse con password comuni.
  const ip = getClientIp(request.headers);
  const rlIp = rateLimit(`login:ip:${ip}`, 5, 60_000);
  if (!rlIp.ok) {
    return NextResponse.json(
      jsonErrorStructured("RATE_LIMITED", "Troppi tentativi. Riprova tra qualche istante.", requestId),
      { status: 429, headers: { "Retry-After": String(rlIp.retryAfterSec) } }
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
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.flatten().fieldErrors;
    const msg = Object.values(first).flat().join(" ") || "Dati non validi";
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", msg, requestId, parsed.error.flatten()),
      { status: 400 }
    );
  }
  // SOFT_LAUNCH: rate limit per email — 10 tentativi/15min. Aggiunge un
  // secondo strato sopra il lockout per-account, indipendente dall'IP.
  const rlEmail = rateLimit(`login:email:${parsed.data.email}`, 10, 15 * 60_000);
  if (!rlEmail.ok) {
    return NextResponse.json(
      jsonErrorStructured("RATE_LIMITED", "Troppi tentativi per questo account.", requestId),
      { status: 429, headers: { "Retry-After": String(rlEmail.retryAfterSec) } }
    );
  }

  try {
    const result = await loginService(parsed.data);
    if ("twoFactorRequired" in result && result.twoFactorRequired) {
      // Lo step 2FA viene registrato come login completo in /api/auth/2fa/verify
      return NextResponse.json(
        jsonSuccess({ twoFactorRequired: true, challengeId: result.challengeId }, requestId),
        { status: 200 }
      );
    }
    const ctx = readContext(request);
    await recordLogin(result.user.id, "password", { ...ctx, success: true });
    const response = NextResponse.json(
      jsonSuccess(
        { user: result.user, tenant: result.tenant, role: result.role, redirectTo: result.redirectTo },
        requestId
      ),
      { status: 200 }
    );
    response.cookies.set(
      getCookieName(),
      result.sessionToken,
      getCookieOptions({ rememberMe: result.rememberMe })
    );
    return response;
  } catch (e) {
    if (e instanceof AuthError) {
      if (e.code === AuthErrorCode.AUTH_LOCKED) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId),
          { status: 423 }
        );
      }
      if (e.code === AuthErrorCode.INVALID_CREDENTIALS) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId),
          { status: 401 }
        );
      }
      if (e.code === AuthErrorCode.VALIDATION_ERROR) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId, e.details),
          { status: 400 }
        );
      }
    }
    return NextResponse.json(
      jsonError("Errore interno", requestId),
      { status: 500 }
    );
  }
}
