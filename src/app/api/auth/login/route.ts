import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getCookieName, getCookieOptions } from "@/lib/auth";
import { checkRateLimit, clientIpFromHeaders, RATE_LIMITS } from "@/lib/rate-limit";
import { login as loginService, recordLogin, AuthError, AuthErrorCode } from "@/services/auth.service";

function tooManyRequests(requestId: string, retryAfterSeconds: number) {
  return NextResponse.json(
    jsonErrorStructured(
      "RATE_LIMITED",
      `Troppi tentativi. Riprova tra ${retryAfterSeconds} secondi.`,
      requestId
    ),
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
  );
}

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

  // Rate limit per IP prima del parse: blocca brute-force distribuito su
  // molte email. Il lockout per-account (failed_login_count) copre il resto.
  const ip = clientIpFromHeaders(request.headers);
  const ipCheck = checkRateLimit(`login:ip:${ip}`, RATE_LIMITS.loginPerIp);
  if (!ipCheck.allowed) return tooManyRequests(requestId, ipCheck.retryAfterSeconds);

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
  // Secondo livello mirato: stessa coppia IP+email, finestra più stretta.
  const emailCheck = checkRateLimit(
    `login:ip-email:${ip}:${parsed.data.email}`,
    RATE_LIMITS.loginPerIpEmail
  );
  if (!emailCheck.allowed) return tooManyRequests(requestId, emailCheck.retryAfterSeconds);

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
