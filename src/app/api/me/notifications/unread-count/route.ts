import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import * as notificationsRepo from "@/repos/notifications.repo";

/**
 * GET /api/me/notifications/unread-count — numero di notifiche non lette dell'utente.
 * Usato dalla campanella nell'header per il badge.
 */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }
  const count = notificationsRepo.countUnread(auth.session.uid);
  return NextResponse.json(jsonSuccess({ count }, requestId));
}
