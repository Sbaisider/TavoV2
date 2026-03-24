import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth, requireAdmin } from "@/lib/auth";
import * as floorplanLayoutsService from "@/services/floorplan-layouts.service";
import { LAYOUT_ERROR_CODES } from "@/services/floorplan-layouts.service";

type Params = { params: Promise<{ layoutId: string }> };

/** POST /api/admin/floorplans/:layoutId/publish — publish draft (platform admin only). */
export async function POST(request: NextRequest, { params }: Params) {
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
  const result = await floorplanLayoutsService.publishLayout(layoutId, auth.session.uid);

  if (!result.ok) {
    const status =
      result.code === LAYOUT_ERROR_CODES.LAYOUT_NOT_FOUND
        ? 404
        : result.code === LAYOUT_ERROR_CODES.LAYOUT_NOT_DRAFT ||
            result.code === LAYOUT_ERROR_CODES.INVALID_FLOORPLAN_LAYOUT
          ? 400
          : result.code === LAYOUT_ERROR_CODES.PUBLISH_CONFLICT
            ? 409
            : 403;
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId, result.details),
      { status }
    );
  }
  return NextResponse.json(jsonSuccess(result.layout, requestId));
}
