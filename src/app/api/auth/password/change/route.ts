/**
 * POST /api/auth/password/change
 * Body: { currentPassword: string; newPassword: string }
 * Cambio password autenticato (richiede sessione valida + password corrente).
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getSessionFromRequest } from "@/lib/auth";
import { changePassword, AuthError, AuthErrorCode } from "@/services/auth.service";

export const runtime = "nodejs";

const bodySchema = z.object({
  currentPassword: z.string().min(1, "Password attuale richiesta"),
  newPassword: z.string().min(8, "Nuova password almeno 8 caratteri"),
});

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione non valida o scaduta", requestId),
      { status: 401 }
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
    await changePassword(session.uid, parsed.data);
    return NextResponse.json(jsonSuccess({ ok: true }, requestId), { status: 200 });
  } catch (e) {
    if (e instanceof AuthError) {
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
    console.error("[/api/auth/password/change] error", { requestId, error: e });
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
