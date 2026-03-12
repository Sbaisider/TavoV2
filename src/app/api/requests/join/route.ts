import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { createJoinRequest } from "@/services/requests.service";

export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(
      jsonError("Unauthorized", requestId),
      { status: 401 }
    );
  }
  const userId = auth.session.userId;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonError("Invalid JSON body", requestId),
      { status: 400 }
    );
  }
  const { targetTenantId, requestedRole, requestedScopeJson } = body as Record<string, unknown>;
  if (!targetTenantId || !requestedRole) {
    return NextResponse.json(
      jsonError("targetTenantId and requestedRole are required", requestId),
      { status: 400 }
    );
  }
  const result = await createJoinRequest(userId, {
    targetTenantId: String(targetTenantId),
    requestedRole: String(requestedRole),
    requestedScopeJson:
      requestedScopeJson != null ? String(requestedScopeJson) : undefined,
  });
  if ("error" in result) {
    return NextResponse.json(
      jsonError(result.error, requestId),
      { status: 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ id: result.id }, requestId));
}
