/**
 * POST /api/auth/password/forgot
 * Body: { email: string }
 *
 * Anti-enumeration: ritorna SEMPRE 200 ok=true, anche se l'email non esiste.
 * Il vero invio email avviene solo se l'utente esiste (logica nel service).
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requestPasswordReset, AuthError, AuthErrorCode } from "@/services/auth.service";
// SOFT_LAUNCH: rate limit
import { rateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

const bodySchema = z.object({
  email: z.string().email("Email non valida").transform((s) => s.trim().toLowerCase()),
});

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);

  // SOFT_LAUNCH: rate limit per IP — 3 tentativi/min. Anti spam reset email.
  const ip = getClientIp(request.headers);
  const rlIp = rateLimit(`forgot:ip:${ip}`, 3, 60_000);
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
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Email non valida", requestId),
      { status: 400 }
    );
  }
  // SOFT_LAUNCH: rate limit per email — 3 tentativi/15min. Anti-bombardamento
  // di reset email a un singolo account.
  const rlEmail = rateLimit(`forgot:email:${parsed.data.email}`, 3, 15 * 60_000);
  if (!rlEmail.ok) {
    // Anti-enumeration: ritorniamo comunque 200 ok=true per non rivelare
    // che la mail è stata "raggiunta" troppe volte.
    return NextResponse.json(jsonSuccess({ ok: true }, requestId), { status: 200 });
  }

  try {
    await requestPasswordReset(parsed.data);
    return NextResponse.json(jsonSuccess({ ok: true }, requestId), { status: 200 });
  } catch (e) {
    if (e instanceof AuthError && e.code === AuthErrorCode.VALIDATION_ERROR) {
      return NextResponse.json(
        jsonErrorStructured(e.code, e.message, requestId),
        { status: 400 }
      );
    }
    // Anti-enumeration: anche su errore interno ritorniamo successo per non rivelare nulla.
    console.error("[/api/auth/password/forgot] error", { requestId, error: e });
    return NextResponse.json(jsonSuccess({ ok: true }, requestId), { status: 200 });
  }
}
