import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonError } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import { db } from "@/db";
import { prListEntries } from "@/db/schema";
import { eq } from "drizzle-orm";
import { checkinEntry } from "@/services/pr.service";

type Params = { params: Promise<{ entryId: string }> };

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
  const { entryId } = await params;
  if (!entryId) {
    return NextResponse.json(
      jsonError("entryId is required", requestId),
      { status: 400 }
    );
  }
  const entry = await db.query.prListEntries.findFirst({
    where: eq(prListEntries.id, entryId),
    columns: { tenantId: true },
  });
  if (!entry) {
    return NextResponse.json(
      jsonError("Entry not found", requestId),
      { status: 404 }
    );
  }
  const membership = await requireMembership(entry.tenantId, auth.session);
  if (!membership || !requireApproverRole(membership.membership.role)) {
    return NextResponse.json(
      jsonError("Forbidden: you cannot check in this entry", requestId),
      { status: 403 }
    );
  }
  const result = await checkinEntry(userId, entryId);
  if ("error" in result) {
    return NextResponse.json(
      jsonError(result.error, requestId),
      { status: 400 }
    );
  }
  return NextResponse.json(jsonSuccess({ ok: true }, requestId));
}
