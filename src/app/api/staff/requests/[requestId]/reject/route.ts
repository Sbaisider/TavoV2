import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import { db } from "@/db";
import { accessRequests, memberships } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { rejectRequest } from "@/services/requests.service";

type Params = { params: Promise<{ requestId: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(
      jsonError("Unauthorized", requestId),
      { status: 401 }
    );
  }
  const userId = auth.session.userId;
  const { requestId: reqId } = await params;
  if (!reqId) {
    return NextResponse.json(
      jsonError("requestId is required", requestId),
      { status: 400 }
    );
  }
  const accessReq = await db.query.accessRequests.findFirst({
    where: eq(accessRequests.id, reqId),
    columns: { type: true, targetTenantId: true },
  });
  if (!accessReq) {
    return NextResponse.json(
      jsonError("Request not found", requestId),
      { status: 404 }
    );
  }
  if (accessReq.type === "JOIN_CLUB" && accessReq.targetTenantId) {
    const membership = await requireMembership(
      accessReq.targetTenantId,
      auth.session
    );
    if (!membership || !requireApproverRole(membership.membership.role)) {
      return NextResponse.json(
        jsonError("Forbidden: you cannot reject this request", requestId),
        { status: 403 }
      );
    }
  } else if (accessReq.type === "AFFILIATE_CLUB") {
    const myMemberships = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, userId),
          sql`${memberships.revokedAt} IS NULL`
        )
      );
    if (!myMemberships.some((m) => requireApproverRole(m.role))) {
      return NextResponse.json(
        jsonError("Forbidden: admin, manager or owner role required", requestId),
        { status: 403 }
      );
    }
  }
  let body: unknown;
  try {
    body = await request.json().catch(() => ({}));
  } catch {
    body = {};
  }
  const noteFromAdmin = (body as Record<string, unknown>)?.noteFromAdmin;
  const result = await rejectRequest(
    userId,
    reqId,
    noteFromAdmin != null ? String(noteFromAdmin) : undefined
  );
  if ("error" in result) {
    return NextResponse.json(
      jsonError(result.error, requestId),
      { status: 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
