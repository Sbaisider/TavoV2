/**
 * POST /api/me/email/request-change
 * Body: { newEmail: string }
 * Avvia il flusso di cambio email: il link di verifica e' inviato al NUOVO indirizzo.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requestEmailChange, AuthError, AuthErrorCode } from "@/services/auth.service";

export const runtime = "nodejs";

const bodySchema = z.object({
  newEmail: z.string().email("Email non valida").transform((s) => s.trim().toLowerCase()),
});

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione non valida o scaduta", requestId),
      { status: 401 }
    );
  }
  const session = auth.session;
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
  try {
    await requestEmailChange(session.uid, parsed.data);
    return NextResponse.json(jsonSuccess({ ok: true }, requestId), { status: 200 });
  } catch (e) {
    if (e instanceof AuthError) {
      if (e.code === AuthErrorCode.VALIDATION_ERROR) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId),
          { status: 400 }
        );
      }
      if (e.code === AuthErrorCode.INVALID_CREDENTIALS) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId),
          { status: 401 }
        );
      }
    }
    console.error("[/api/me/email/request-change] error", { requestId, error: e });
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
