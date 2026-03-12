import { NextResponse } from "next/server";
import { jsonSuccess, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import { db } from "@/db";
import { memberships } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { listStaffAccessRequests } from "@/services/requests.service";

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session || auth.session.userId === undefined) {
    return NextResponse.json(
      jsonError("Unauthorized", requestId),
      { status: 401 }
    );
  }
  const userId = auth.session.userId;
  const myMemberships = await db
    .select({ tenantId: memberships.tenantId, role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        sql`${memberships.revokedAt} IS NULL`
      )
    );
  const hasApproverRole = myMemberships.some((m) =>
    requireApproverRole(m.role)
  );
  if (!hasApproverRole) {
    return NextResponse.json(
      jsonError("Forbidden: admin, manager or owner role required", requestId),
      { status: 403 }
    );
  }
  const requests = await listStaffAccessRequests(userId);
  return NextResponse.json(jsonSuccess(requests, requestId));
}
