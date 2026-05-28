import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getCookieName, getCookieOptions } from "@/lib/auth";
import {
  verify2fa as verify2faService,
  recordLogin,
  AuthError,
  AuthErrorCode,
} from "@/services/auth.service";
// SOFT_LAUNCH: rate limit
import { rateLimit, getClientIp } from "@/lib/rate-limit";

const bodySchema = z
  .object({
    challengeId: z.string().uuid(),
    code: z.string().optional(),
    recoveryCode: z.string().optional(),
  })
  .refine((d) => Boolean(d.code || d.recoveryCode), {
    message: "Inserisci un codice 2FA o un codice di backup",
    path: ["code"],
  });

function readContext(request: NextRequest): { ipAddress: string | null; userAgent: string | null } {
  const xfwd = request.headers.get("x-forwarded-for");
  const ipAddress = xfwd ? xfwd.split(",")[0]?.trim() ?? null : request.headers.get("x-real-ip");
  const userAgent = request.headers.get("user-agent");
  return { ipAddress, userAgent };
}

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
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
    const msg =
      parsed.error.flatten().fieldErrors.code?.join(" ") ||
      parsed.error.flatten().formErrors.join(" ") ||
      "Codice non valido";
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", msg, requestId, parsed.error.flatten()),
      { status: 400 }
    );
  }
  // SOFT_LAUNCH: rate limit per challengeId — 5 tentativi/15min. I codici
  // 2FA sono 6 cifre (10^6 combinazioni): senza questo limite un attaccante
  // con un challengeId valido potrebbe brute-forzare il codice.
  const rl2fa = rateLimit(`2fa:challenge:${parsed.data.challengeId}`, 5, 15 * 60_000);
  if (!rl2fa.ok) {
    return NextResponse.json(
      jsonErrorStructured("RATE_LIMITED", "Troppi tentativi sul codice 2FA.", requestId),
      { status: 429, headers: { "Retry-After": String(rl2fa.retryAfterSec) } }
    );
  }

  // SOFT_LAUNCH: rate limit per IP — 10 tentativi/min. Anti spray su
  // challengeId generati programmaticamente.
  const ip = getClientIp(request.headers);
  const rlIp = rateLimit(`2fa:ip:${ip}`, 10, 60_000);
  if (!rlIp.ok) {
    return NextResponse.json(
      jsonErrorStructured("RATE_LIMITED", "Troppi tentativi. Riprova tra qualche istante.", requestId),
      { status: 429, headers: { "Retry-After": String(rlIp.retryAfterSec) } }
    );
  }

  try {
    const result = await verify2faService(parsed.data);
    const ctx = readContext(request);
    await recordLogin(result.user.id, result.method, { ...ctx, success: true });
    const response = NextResponse.json(
      jsonSuccess(
        { user: result.user, tenant: result.tenant, role: result.role, redirectTo: result.redirectTo },
        requestId
      ),
      { status: 200 }
    );
    response.cookies.set(getCookieName(), result.sessionToken, getCookieOptions());
    return response;
  } catch (e) {
    if (e instanceof AuthError) {
      if (
        e.code === AuthErrorCode.TWO_FACTOR_INVALID ||
        e.code === AuthErrorCode.RECOVERY_CODE_INVALID ||
        e.code === AuthErrorCode.CHALLENGE_EXPIRED ||
        e.code === AuthErrorCode.VALIDATION_ERROR
      ) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId, e.details),
          { status: 400 }
        );
      }
    }
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
