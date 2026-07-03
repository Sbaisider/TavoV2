/**
 * PATCH /api/me/profile
 * Body: { displayName?: string; phone?: string | null }
 * Aggiorna i campi modificabili del profilo utente.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { updateProfile, AuthError, AuthErrorCode } from "@/services/auth.service";

export const runtime = "nodejs";

const bodySchema = z.object({
  displayName: z.string().min(1).max(80).optional(),
  phone: z.string().max(40).nullable().optional(),
});

export async function PATCH(request: NextRequest) {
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
      jsonErrorStructured("VALIDATION_ERROR", "Dati non validi", requestId, parsed.error.flatten()),
      { status: 400 }
    );
  }

  try {
    await updateProfile(session.uid, parsed.data);
    return NextResponse.json(jsonSuccess({ ok: true }, requestId), { status: 200 });
  } catch (e) {
    if (e instanceof AuthError) {
      const status = e.code === AuthErrorCode.VALIDATION_ERROR ? 400 : 401;
      return NextResponse.json(
        jsonErrorStructured(e.code, e.message, requestId, e.details),
        { status }
      );
    }
    console.error("[/api/me/profile] error", { requestId, error: e });
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
