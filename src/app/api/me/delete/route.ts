/**
 * POST /api/me/delete
 * Body: { password?: string }
 * Soft delete dell'account dell'utente corrente (set users.disabled_at).
 * Logout immediato dopo (cookie sessione invalidato dal client).
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { getCookieName, getClearCookieOptions } from "@/lib/auth";
import { requireFreshAuth } from "@/lib/auth-guards";
import { deleteAccount, AuthError, AuthErrorCode } from "@/services/auth.service";

export const runtime = "nodejs";

const bodySchema = z.object({
  password: z.string().optional(),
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

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    /* empty body OK */
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Dati non validi", requestId),
      { status: 400 }
    );
  }

  try {
    await deleteAccount(session.uid, parsed.data);
    const response = NextResponse.json(jsonSuccess({ ok: true }, requestId), { status: 200 });
    // Logout: clear cookie sessione subito.
    response.cookies.set(getCookieName(), "", getClearCookieOptions());
    return response;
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
          jsonErrorStructured(e.code, e.message, requestId),
          { status: 400 }
        );
      }
    }
    console.error("[/api/me/delete] error", { requestId, error: e });
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
