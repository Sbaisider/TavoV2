import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import * as notificationsRepo from "@/repos/notifications.repo";

/**
 * POST /api/me/notifications/mark-all-read — marca tutte le notifiche dell'utente come lette.
 * Risponde con il numero di righe aggiornate.
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }
  const updated = notificationsRepo.markAllRead(auth.session.uid);
  return NextResponse.json(jsonSuccess({ updated }, requestId));
}
