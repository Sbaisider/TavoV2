import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { joinPrList } from "@/services/pr.service";

type Params = { params: Promise<{ listId: string }> };

/**
 * POST /api/pr-lists/[listId]/join — requires auth.
 * Idempotent: returns existing signup if already joined.
 */
export async function POST(request: NextRequest, { params }: Params) {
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
  let body: { pax?: number } = {};
  try {
    body = await request.json();
  } catch {
    // optional body
  }
  const pax = body.pax != null ? Math.max(1, Math.min(10, body.pax)) : 1;
  const result = await joinPrList(listId, auth.session.uid, pax);
  if ("error" in result) {
    const isNotFound = result.error.toLowerCase().includes("not found");
    return NextResponse.json(
      jsonErrorStructured(
        isNotFound ? "NOT_FOUND" : "VALIDATION_ERROR",
        result.error,
        requestId
      ),
      { status: isNotFound ? 404 : 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ signup: result.signup }, requestId));
}
