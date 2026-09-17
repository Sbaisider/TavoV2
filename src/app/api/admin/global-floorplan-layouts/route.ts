import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import * as globalLayoutsRepo from "@/repos/global-floorplan-layouts.repo";
import type { FloorPlanDocument } from "@/lib/floorPlanDocument";
import { documentToJson, parseDocumentJson } from "@/lib/floorPlanDocument";

/**
 * GET /api/admin/global-floorplan-layouts — list all global reusable layouts (platform admin).
 */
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

  const rows = await globalLayoutsRepo.listAll();
  return NextResponse.json(
    jsonSuccess(
      rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.createdAt, updatedAt: r.updatedAt })),
      requestId
    )
  );
}

/**
 * POST /api/admin/global-floorplan-layouts
 * Body: { name: string, data: FloorPlanDocument }
 */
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
  const dataRaw = body.data;
  if (!name || name.length > 200) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Nome layout obbligatorio (max 200 caratteri)", requestId),
      { status: 400 }
    );
  }
  if (dataRaw == null || typeof dataRaw !== "object") {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "data (documento piantina) obbligatorio", requestId),
      { status: 400 }
    );
  }

  let storedJson: string;
  try {
    storedJson = documentToJson(parseDocumentJson(JSON.stringify(dataRaw as FloorPlanDocument)));
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Documento piantina non valido", requestId),
      { status: 400 }
    );
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  await globalLayoutsRepo.create({
    id,
    name,
    data: storedJson,
    createdAt: now,
    updatedAt: now,
  });

  return NextResponse.json(jsonSuccess({ id, name, createdAt: now, updatedAt: now }, requestId));
}
