import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth, requireAdmin } from "@/lib/auth";
import { approveRequest } from "@/services/requests.service";

/**
 * POST /api/admin/affiliations/[id]/approve — admin only.
 * Creates tenant + membership OWNER for AFFILIATE_CLUB request.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const adminCheck = requireAdmin(auth.session);
  if (!adminCheck.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso riservato agli amministratori", requestId),
      { status: 403 }
    );
  }
  const { id } = await params;
  const result = await approveRequest(auth.session.uid, id);
  if ("error" in result) {
    const code = result.error === "Request not found" ? "NOT_FOUND" : "VALIDATION_ERROR";
    return NextResponse.json(
      jsonErrorStructured(code, result.error, requestId),
      { status: code === "NOT_FOUND" ? 404 : 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
