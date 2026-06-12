import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { checkRateLimit, clientIpFromHeaders, RATE_LIMITS } from "@/lib/rate-limit";
import { register as registerService, AuthError, AuthErrorCode } from "@/services/auth.service";

export const runtime = "nodejs";

const bodySchema = z.object({
  displayName: z.string().min(1, "Nome richiesto").transform((s) => s.trim()),
  email: z.string().email("Email non valida").transform((s) => s.trim().toLowerCase()),
  password: z.string().min(8, "Password almeno 8 caratteri"),
  acceptTerms: z.boolean().refine((v) => v === true, "Devi accettare Termini e Privacy"),
  acceptMarketing: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);

  // Anti-spam: ogni registrazione crea pending_user + invia email di verifica.
  const rl = checkRateLimit(
    `signup:ip:${clientIpFromHeaders(request.headers)}`,
    RATE_LIMITS.signupPerIp
  );
  if (!rl.allowed) {
    return NextResponse.json(
      jsonErrorStructured(
        "RATE_LIMITED",
        `Troppe registrazioni da questo indirizzo. Riprova tra ${rl.retryAfterSeconds} secondi.`,
        requestId
      ),
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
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
  try {
    const result = await registerService(parsed.data);
    return NextResponse.json(
      jsonSuccess({ status: result.status }, requestId),
      { status: 201 }
    );
  } catch (e) {
    if (e instanceof AuthError) {
      if (e.code === AuthErrorCode.EMAIL_EXISTS || e.code === AuthErrorCode.TENANT_SLUG_EXISTS) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId, e.details),
          { status: 409 }
        );
      }
      if (e.code === AuthErrorCode.VALIDATION_ERROR) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId, e.details),
          { status: 400 }
        );
      }
    }
    // Hard error logging with requestId and DB error code (if present) for debugging 500s
    const errorInfo: Record<string, unknown> = { requestId, error: e as unknown };
    if (e && typeof e === "object" && "code" in e) {
      // SqliteError and similar drivers usually expose a `code` property.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      errorInfo.code = (e as any).code;
    }
    console.error("[/api/auth/register] Unhandled error", errorInfo);
    return NextResponse.json(
      jsonError("Errore interno", requestId),
      { status: 500 }
    );
  }
}
