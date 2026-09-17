import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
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
  if (process.env.NODE_ENV !== "production") {
    console.log("[/api/admin/affiliations/approve] params.id (access request id):", id);
  }
  let result: Awaited<ReturnType<typeof approveRequest>>;
  try {
    result = await approveRequest(auth.session.uid, id);
  } catch (err) {
    console.error("[/api/admin/affiliations/approve] approveRequest threw:", err);
    return NextResponse.json(
      jsonErrorStructured("INTERNAL_ERROR", "Errore durante l'approvazione", requestId),
      { status: 500 }
    );
  }
  if ("error" in result) {
    const code = result.error === "Request not found" ? "NOT_FOUND" : "VALIDATION_ERROR";
    return NextResponse.json(
      jsonErrorStructured(code, result.error, requestId),
      { status: code === "NOT_FOUND" ? 404 : 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
