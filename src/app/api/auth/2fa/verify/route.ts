import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getCookieName, getCookieOptions } from "@/lib/auth";
import { checkRateLimit, clientIpFromHeaders, RATE_LIMITS } from "@/lib/rate-limit";
import {
  verify2fa as verify2faService,
  recordLogin,
  AuthError,
  AuthErrorCode,
} from "@/services/auth.service";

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

  // Anti brute-force sui codici 2FA (TOTP 6 cifre + recovery code): limite per IP
  // prima del parse, poi per singolo challenge dopo aver letto il challengeId.
  const ip = clientIpFromHeaders(request.headers);
  const ipCheck = checkRateLimit(`2fa:ip:${ip}`, RATE_LIMITS.twoFaVerifyPerIp);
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
    const msg =
      parsed.error.flatten().fieldErrors.code?.join(" ") ||
      parsed.error.flatten().formErrors.join(" ") ||
      "Codice non valido";
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", msg, requestId, parsed.error.flatten()),
      { status: 400 }
    );
  }

  const challengeCheck = checkRateLimit(
    `2fa:challenge:${parsed.data.challengeId}`,
    RATE_LIMITS.twoFaVerifyPerChallenge
  );
  if (!challengeCheck.allowed) return tooManyRequests(requestId, challengeCheck.retryAfterSeconds);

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
    response.cookies.set(
      getCookieName(),
      result.sessionToken,
      getCookieOptions({ rememberMe: result.rememberMe })
    );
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
      // TS-0.1: account disabilitato tra password e verifica 2FA → 401, non 500.
      if (e.code === AuthErrorCode.INVALID_CREDENTIALS) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId),
          { status: 401 }
        );
      }
    }
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
