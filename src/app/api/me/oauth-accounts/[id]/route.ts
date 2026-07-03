/**
 * DELETE /api/me/oauth-accounts/:id
 * Scollega un provider OAuth dall'account dell'utente corrente.
 *
 * Safety: rifiuta lo scollegamento se l'utente e' OAuth-only e questo e' l'ultimo
 * provider rimasto (altrimenti rimarrebbe senza modo di accedere).
 */
import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import * as oauthAccountsRepo from "@/repos/oauthAccounts.repo";
import * as usersRepo from "@/repos/users.repo";
import { recordAuthEvent } from "@/repos/auditLog.repo";

export const runtime = "nodejs";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione non valida o scaduta", requestId),
      { status: 401 }
    );
  }
  const session = auth.session;

  const { id } = await params;
  if (!id) {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "ID mancante", requestId),
      { status: 400 }
    );
  }

  try {
    const accounts = await oauthAccountsRepo.findByUser(session.uid);
    const target = accounts.find((a) => a.id === id);
    if (!target) {
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", "Provider non trovato", requestId),
        { status: 404 }
      );
    }
    // Safety: ultimo provider e password placeholder → l'utente perderebbe l'accesso.
    const user = await usersRepo.findById(session.uid);
    const isOauthOnly = user?.passwordHash === "oauth-only:noop";
    if (isOauthOnly && accounts.length === 1) {
      return NextResponse.json(
        jsonErrorStructured(
          "LAST_LOGIN_METHOD",
          "Questo è l'unico metodo di accesso. Imposta prima una password tramite 'Password dimenticata'.",
          requestId
        ),
        { status: 400 }
      );
    }
    await oauthAccountsRepo.unlinkAccount(id);
    await recordAuthEvent(session.uid, "auth.oauth_unlinked", { provider: target.provider });
    return NextResponse.json(jsonSuccess({ ok: true }, requestId), { status: 200 });
  } catch (e) {
    console.error("[/api/me/oauth-accounts/[id]] error", { requestId, error: e });
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
