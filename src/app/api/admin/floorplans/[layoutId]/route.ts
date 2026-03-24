import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth, requireAdmin } from "@/lib/auth";
import * as floorplanLayoutsService from "@/services/floorplan-layouts.service";
import { LAYOUT_ERROR_CODES } from "@/services/floorplan-layouts.service";

type Params = { params: Promise<{ layoutId: string }> };

/** GET /api/admin/floorplans/:layoutId — get one layout (platform admin only). */
export async function GET(request: NextRequest, { params }: Params) {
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
  const { layoutId } = await params;
  const layout = await floorplanLayoutsService.getLayoutById(layoutId);
  if (!layout) {
    return NextResponse.json(
      jsonErrorStructured(LAYOUT_ERROR_CODES.LAYOUT_NOT_FOUND, "Layout non trovato", requestId),
      { status: 404 }
    );
  }
  return NextResponse.json(jsonSuccess(layout, requestId));
}

/** PUT /api/admin/floorplans/:layoutId — update draft (platform admin only). */
export async function PUT(request: NextRequest, { params }: Params) {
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
  const { layoutId } = await params;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }
  const name = typeof body.name === "string" ? body.name.trim() : undefined;
  const layoutJson =
    body.layoutJson != null && typeof body.layoutJson === "object" ? body.layoutJson : undefined;

  const result = await floorplanLayoutsService.updateDraftLayout(
    layoutId,
    { name, layoutJson },
    auth.session.uid
  );

  if (!result.ok) {
    const status =
      result.code === LAYOUT_ERROR_CODES.LAYOUT_NOT_FOUND
        ? 404
        : result.code === LAYOUT_ERROR_CODES.LAYOUT_NOT_DRAFT ||
            result.code === LAYOUT_ERROR_CODES.INVALID_FLOORPLAN_LAYOUT
          ? 400
          : 403;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId, result.details),
      { status }
    );
  }
  return NextResponse.json(jsonSuccess(result.layout, requestId));
}
