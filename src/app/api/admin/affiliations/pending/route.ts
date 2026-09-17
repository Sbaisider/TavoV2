import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import { listPendingAffiliationRequests } from "@/services/requests.service";

/**
 * GET /api/admin/affiliations/pending — admin only.
 * Returns PENDING AFFILIATE_CLUB requests.
 */
export async function GET(request: NextRequest) {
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
  const list = await listPendingAffiliationRequests();
  return NextResponse.json(jsonSuccess({ items: list }, requestId));
}
