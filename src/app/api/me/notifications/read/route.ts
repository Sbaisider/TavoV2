import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import * as notificationsRepo from "@/repos/notifications.repo";

/**
 * POST /api/me/notifications/read — body: { id: string }. Marks one notification as read.
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }
  let body: { id?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Body JSON non valido", requestId), { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "id obbligatorio", requestId), { status: 400 });
  }
  notificationsRepo.markRead(id, auth.session.uid);
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
