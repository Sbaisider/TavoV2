import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { getLatestAffiliationRequestForUser } from "@/services/requests.service";

/** Always use fresh DB state; do not cache. */
export const dynamic = "force-dynamic";

/**
 * GET /api/me/affiliation-status — latest AFFILIATE_CLUB request status for the current user.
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
  const latest = await getLatestAffiliationRequestForUser(auth.session.uid);
  return NextResponse.json(jsonSuccess({ request: latest }, requestId));
}
