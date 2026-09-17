import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import * as floorplanTemplatesRepo from "@/repos/floorplan-templates.repo";

type Params = { params: Promise<{ id: string }> };

/** GET /api/admin/floorplan-templates/:id — get one template (platform admin only). */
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
  return NextResponse.json(jsonSuccess(row, requestId));
}

/** PATCH /api/admin/floorplan-templates/:id — update template metadata (platform admin only). */
export async function PATCH(request: NextRequest, { params }: Params) {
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
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }
  const updates: floorplanTemplatesRepo.UpdateFloorplanTemplate = { updatedAt: new Date().toISOString() };
  if (body.name !== undefined && typeof body.name === "string") {
    const name = body.name.trim();
    if (name.length >= 2 && name.length <= 120) updates.name = name;
  }
  if (body.status !== undefined && (body.status === "draft" || body.status === "active")) {
    updates.status = body.status;
  }
  await floorplanTemplatesRepo.update(id, updates);
  const updated = await floorplanTemplatesRepo.getById(id);
  return NextResponse.json(jsonSuccess(updated ?? row, requestId));
}
