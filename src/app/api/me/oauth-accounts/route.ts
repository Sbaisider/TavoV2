/**
 * GET /api/me/oauth-accounts
 * Lista i provider OAuth collegati al profilo (Google/Apple/Microsoft).
 */
import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import * as oauthAccountsRepo from "@/repos/oauthAccounts.repo";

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
    const accounts = await oauthAccountsRepo.findByUser(session.uid);
    return NextResponse.json(
      jsonSuccess(
        {
          accounts: accounts.map((a) => ({
            id: a.id,
            provider: a.provider,
            email: a.email,
            createdAt: a.createdAt,
            lastUsedAt: a.lastUsedAt,
          })),
        },
        requestId
      ),
      { status: 200 }
    );
  } catch (e) {
    console.error("[/api/me/oauth-accounts] error", { requestId, error: e });
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
