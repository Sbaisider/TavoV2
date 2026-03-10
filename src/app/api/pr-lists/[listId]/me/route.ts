import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { findMySignup } from "@/services/pr.service";

type Params = { params: Promise<{ listId: string }> };

/**
 * GET /api/pr-lists/[listId]/me — requires auth.
 * Returns user's signup for the list, or null.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Accesso richiesto", requestId),
      { status: 401 }
    );
  }
  const { listId } = await params;
  if (!listId) {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "listId richiesto", requestId),
      { status: 400 }
    );
  }
  const signup = await findMySignup(listId, auth.session.uid);
  return NextResponse.json(jsonSuccess({ signup }, requestId));
}
