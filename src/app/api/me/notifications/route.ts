import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import * as notificationsRepo from "@/repos/notifications.repo";

/**
 * GET /api/me/notifications — logged-in user's notifications (e.g. affiliation rejected).
 */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const unreadOnly = request.nextUrl.searchParams.get("unreadOnly") === "true";
  const list = await notificationsRepo.listByUserId(auth.session.uid, unreadOnly);
  return NextResponse.json(jsonSuccess({ notifications: list }, requestId));
}
