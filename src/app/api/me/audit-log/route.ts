/**
 * GET /api/me/audit-log?limit=50
 * Ritorna le ultime N entry dell'audit_log filtrate per actor_user_id = current user.
 * Mostra solo azioni dell'utente stesso (no azioni di altri sul suo tenant).
 */
import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { eq, desc } from "drizzle-orm";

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
  const rawLimit = Number(request.nextUrl.searchParams.get("limit") || "50");
  const limit = Math.min(Math.max(1, isFinite(rawLimit) ? rawLimit : 50), 200);
  try {
    const entries = await db.query.auditLog.findMany({
      where: eq(auditLog.actorUserId, session.uid),
      orderBy: [desc(auditLog.createdAt)],
      limit,
    });
    return NextResponse.json(
      jsonSuccess(
        {
          entries: entries.map((e) => ({
            action: e.action,
            entityType: e.entityType,
            entityId: e.entityId,
            createdAt: e.createdAt,
          })),
        },
        requestId
      ),
      { status: 200 }
    );
  } catch (e) {
    console.error("[/api/me/audit-log] error", { requestId, error: e });
    return NextResponse.json(jsonError("Errore interno", requestId), { status: 500 });
  }
}
