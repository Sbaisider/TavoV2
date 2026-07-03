/**
 * GET /api/me/login-history?limit=20
 * Ritorna gli ultimi N accessi dell'utente (default 20, max 50).
 */
import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { getRecentLoginHistory } from "@/services/auth.service";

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
  const rawLimit = Number(request.nextUrl.searchParams.get("limit") || "20");
  const limit = Math.min(Math.max(1, isFinite(rawLimit) ? rawLimit : 20), 50);
  try {
    const entries = await getRecentLoginHistory(session.uid, limit);
    return NextResponse.json(
      jsonSuccess(
        {
          entries: entries.map((e) => ({
            id: e.id,
            loggedInAt: e.loggedInAt,
            method: e.method,
            success: e.success,
            ipAddress: e.ipAddress,
            userAgent: e.userAgent,
          })),
        },
        requestId
      ),
      { status: 200 }
    );
  } catch (e) {
    console.error("[/api/me/login-history] error", { requestId, error: e });
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
