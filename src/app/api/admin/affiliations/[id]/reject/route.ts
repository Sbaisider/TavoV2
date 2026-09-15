import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import { rejectRequest } from "@/services/requests.service";

/**
 * POST /api/admin/affiliations/[id]/reject — admin only.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const adminCheck = await requireAdmin(auth.session);
  if (!adminCheck.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso riservato agli amministratori", requestId),
      { status: 403 }
    );
  }
  const { id } = await params;
  let body: { noteFromAdmin?: string } = {};
  try {
    body = await request.json();
  } catch {
    // optional body
  }
  const result = await rejectRequest(auth.session.uid, id, body.noteFromAdmin);
  if ("error" in result) {
    const code = result.error === "Request not found" ? "NOT_FOUND" : "VALIDATION_ERROR";
    return NextResponse.json(
      jsonErrorStructured(code, result.error, requestId),
      { status: code === "NOT_FOUND" ? 404 : 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
