import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import * as floorplanTemplatesRepo from "@/repos/floorplan-templates.repo";
import { createEmptyDocument, documentToJson } from "@/lib/floorPlanDocument";

/** GET /api/admin/floorplan-templates — list all templates (platform admin only). */
export async function GET(request: NextRequest) {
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
  const list = await floorplanTemplatesRepo.listAll();
  return NextResponse.json(jsonSuccess(list, requestId));
}

/** POST /api/admin/floorplan-templates — create template (platform admin only). */
export async function POST(request: NextRequest) {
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
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 120) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Il nome deve essere tra 2 e 120 caratteri", requestId),
      { status: 400 }
    );
  }
  const canvasW = typeof body.canvasW === "number" ? body.canvasW : 1920;
  const canvasH = typeof body.canvasH === "number" ? body.canvasH : 1080;
  const w = Math.max(100, Math.min(10000, canvasW));
  const h = Math.max(100, Math.min(10000, canvasH));
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const doc = createEmptyDocument(w, h);
  const documentJson = documentToJson(doc);
  await floorplanTemplatesRepo.create({
    id,
    name,
    status: "draft",
    canvasW: w,
    canvasH: h,
    documentJson,
    createdAt: now,
    updatedAt: now,
  });
  const row = await floorplanTemplatesRepo.getById(id);
  return NextResponse.json(jsonSuccess(row ?? { id, name, status: "draft", canvasW: w, canvasH: h, createdAt: now, updatedAt: now }, requestId));
}
