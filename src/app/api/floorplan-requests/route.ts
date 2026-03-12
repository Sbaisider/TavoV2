import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as floorplanRequestsRepo from "@/repos/floorplan-requests.repo";

/** Club roles allowed to create floorplan requests (owner/manager only; admin excluded for this feature). */
const ALLOWED_ROLES = ["owner", "manager"] as const;

/** GET /api/floorplan-requests?tenantId=... — list requests for the club (any member). Prefer GET /api/club/[clubSlug]/floorplan-requests for slug-based tenant resolution. */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const tenantId = request.nextUrl.searchParams.get("tenantId");
  if (!tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId is required", requestId),
      { status: 400 }
    );
  }
  const ctx = await requireMembership(tenantId, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId),
      { status: 403 }
    );
  }
  const list = await floorplanRequestsRepo.listByTenantId(tenantId);
  return NextResponse.json(jsonSuccess(list, requestId));
}

/** POST /api/floorplan-requests — create floorplan request (owner/admin/manager). Body.tenantId must be a club the user belongs to; prefer POST /api/club/[clubSlug]/floorplan-requests for slug-based resolution. */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }
  const tenantId = typeof body.tenantId === "string" ? body.tenantId.trim() : "";
  if (!tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId is required", requestId),
      { status: 400 }
    );
  }
  const ctx = await requireTenantRole(tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono richiedere una piantina", requestId),
      { status: 403 }
    );
  }
  const locationId = typeof body.locationId === "string" ? body.locationId.trim() || null : null;
  const noteFromUser = typeof body.noteFromUser === "string" ? body.noteFromUser.trim() || null : null;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await floorplanRequestsRepo.create({
    id,
    tenantId,
    requestedByUserId: auth.session.uid,
    locationId,
    noteFromUser,
    status: "PENDING",
    createdAt: now,
  });
  const row = await floorplanRequestsRepo.getById(id);
  return NextResponse.json(jsonSuccess(row!, requestId));
}
