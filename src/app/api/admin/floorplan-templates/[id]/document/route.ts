import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import * as floorplanTemplatesRepo from "@/repos/floorplan-templates.repo";
import { parseDocumentJson } from "@/lib/floorPlanDocument";

type Params = { params: Promise<{ id: string }> };

/** GET /api/admin/floorplan-templates/:id/document — get document JSON (platform admin only). */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const admin = await requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo amministratori piattaforma", requestId),
      { status: 403 }
    );
  }
  const { id } = await params;
  const row = await floorplanTemplatesRepo.getById(id);
  if (!row) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Template non trovato", requestId),
      { status: 404 }
    );
  }
  const doc = parseDocumentJson(row.documentJson);
  return NextResponse.json(jsonSuccess(doc, requestId));
}

/** PUT /api/admin/floorplan-templates/:id/document — save document JSON (platform admin only). */
export async function PUT(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  const admin = await requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo amministratori piattaforma", requestId),
      { status: 403 }
    );
  }
  const { id } = await params;
  const row = await floorplanTemplatesRepo.getById(id);
  if (!row) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Template non trovato", requestId),
      { status: 404 }
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }
  const doc = parseDocumentJson(typeof body === "string" ? body : JSON.stringify(body));
  const documentJson = JSON.stringify(doc);
  await floorplanTemplatesRepo.update(id, {
    documentJson,
    canvasW: doc.canvas.w,
    canvasH: doc.canvas.h,
    updatedAt: new Date().toISOString(),
  });
  return NextResponse.json(jsonSuccess(doc, requestId));
}
