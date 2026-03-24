import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth, requireAdmin } from "@/lib/auth";
import * as floorplanLayoutsService from "@/services/floorplan-layouts.service";
import { LAYOUT_ERROR_CODES } from "@/services/floorplan-layouts.service";

/** GET /api/admin/floorplans?tenantId=... — list layouts/versions for a tenant (platform admin only). */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const admin = requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo amministratori piattaforma", requestId),
      { status: 403 }
    );
  }
  const tenantId = request.nextUrl.searchParams.get("tenantId");
  if (!tenantId || typeof tenantId !== "string") {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId is required", requestId),
      { status: 400 }
    );
  }
  const list = await floorplanLayoutsService.listLayoutsByTenant(tenantId);
  return NextResponse.json(jsonSuccess(list, requestId));
}

/** POST /api/admin/floorplans — create draft layout (platform admin only). */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const admin = requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo amministratori piattaforma", requestId),
      { status: 403 }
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
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId is required", requestId),
      { status: 400 }
    );
  }
  const layoutJson =
    body.layoutJson != null && typeof body.layoutJson === "object" ? body.layoutJson : undefined;
  const sourceRequestId =
    typeof body.sourceRequestId === "string" ? body.sourceRequestId.trim() || null : null;

  const result = await floorplanLayoutsService.createDraftLayout({
    tenantId,
    name: name || "Draft",
    createdByUserId: auth.session.uid,
    layoutJson: layoutJson ?? undefined,
    sourceRequestId,
  });

  if (!result.ok) {
    const status =
      result.code === LAYOUT_ERROR_CODES.TENANT_NOT_FOUND
        ? 404
        : result.code === LAYOUT_ERROR_CODES.INVALID_FLOORPLAN_LAYOUT
          ? 400
          : 403;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId, result.details),
      { status }
    );
  }
  return NextResponse.json(jsonSuccess(result.layout, requestId));
}
