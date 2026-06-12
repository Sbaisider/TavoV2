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
import { checkRateLimit, clientIpFromHeaders, RATE_LIMITS } from "@/lib/rate-limit";
import { requestPasswordReset, AuthError, AuthErrorCode } from "@/services/auth.service";

export const runtime = "nodejs";

const bodySchema = z.object({
  email: z.string().email("Email non valida").transform((s) => s.trim().toLowerCase()),
});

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
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Email non valida", requestId),
      { status: 400 }
    );
  }

  // Ogni richiesta valida spedisce un'email: limite stretto per IP+email.
  // Dopo il parse, così la chiave usa l'email normalizzata.
  const rl = checkRateLimit(
    `pwd-forgot:${clientIpFromHeaders(request.headers)}:${parsed.data.email}`,
    RATE_LIMITS.passwordForgotPerIpEmail
  );
  if (!rl.allowed) {
    return NextResponse.json(
      jsonErrorStructured(
        "RATE_LIMITED",
        `Troppe richieste. Riprova tra ${rl.retryAfterSeconds} secondi.`,
        requestId
      ),
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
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
