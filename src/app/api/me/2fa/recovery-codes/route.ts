/**
 * GET  /api/me/2fa/recovery-codes  → ritorna { remaining: number } (count utilizzabili)
 * POST /api/me/2fa/recovery-codes  → genera nuovi 10 codici (invalida i precedenti),
 *                                   ritorna { codes: string[] } UNA SOLA VOLTA in chiaro
 */
import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import {
  generateRecoveryCodes,
  countRecoveryCodes,
  AuthError,
  AuthErrorCode,
} from "@/services/auth.service";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione non valida o scaduta", requestId),
      { status: 401 }
    );
  }
  const session = auth.session;
  try {
    const remaining = await countRecoveryCodes(session.uid);
    return NextResponse.json(jsonSuccess({ remaining }, requestId), { status: 200 });
  } catch (e) {
    console.error("[/api/me/2fa/recovery-codes GET] error", { requestId, error: e });
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}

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
  try {
    const codes = await generateRecoveryCodes(session.uid);
    return NextResponse.json(jsonSuccess({ codes }, requestId), { status: 200 });
  } catch (e) {
    if (e instanceof AuthError) {
      if (e.code === AuthErrorCode.TWO_FA_NOT_ENABLED) {
        return NextResponse.json(
          jsonErrorStructured(e.code, e.message, requestId),
          { status: 400 }
        );
      }
    }
    console.error("[/api/me/2fa/recovery-codes POST] error", { requestId, error: e });
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
