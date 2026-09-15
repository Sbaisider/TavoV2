import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import * as floorplanTemplatesRepo from "@/repos/floorplan-templates.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import * as locationsRepo from "@/repos/locations.repo";
import { parseDocumentJson } from "@/lib/floorPlanDocument";
import { documentToFloorplanObjects } from "@/services/floorplan-assignment.service";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/floorplan-templates/:id/assign
 * Assign template to a club: creates a derived club floorplan and copies structure into floorplan_objects.
 * Platform admin only.
 */
export async function POST(request: NextRequest, { params }: Params) {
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
  const { id: templateId } = await params;
  const template = await floorplanTemplatesRepo.getById(templateId);
  if (!template) {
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
  const tenantId = typeof body.tenantId === "string" ? body.tenantId.trim() : "";
  const locationId = typeof body.locationId === "string" ? body.locationId.trim() : null;
  const name = typeof body.name === "string" ? body.name.trim() : template.name;

  if (!tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId is required", requestId),
      { status: 400 }
    );
  }

  const location = locationId ? await locationsRepo.getById(locationId) : null;
  if (locationId && !location) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Sede non trovata", requestId),
      { status: 400 }
    );
  }
  if (location && location.tenantId !== tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "La sede non appartiene a questo club", requestId),
      { status: 400 }
    );
  }

  const locId = location?.id ?? locationId;
  if (!locId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "locationId is required (deve essere una sede del club)", requestId),
      { status: 400 }
    );
  }

  const doc = parseDocumentJson(template.documentJson);
  const objects = documentToFloorplanObjects(doc);

  const floorplanId = crypto.randomUUID();
  const now = new Date().toISOString();
  await floorplansRepo.create({
    id: floorplanId,
    tenantId,
    locationId: locId,
    sourceTemplateId: templateId,
    name: name || template.name,
    version: "1",
    width: template.canvasW,
    height: template.canvasH,
    backgroundImage: null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });

  if (objects.length > 0) {
    await floorplanObjectsRepo.replaceAllForFloorplan(
      floorplanId,
      tenantId,
      objects.map((o) => ({
        id: o.id,
        type: o.type,
        isLocked: o.isLocked,
        x: o.x,
        y: o.y,
        width: o.width,
        height: o.height,
        rotation: o.rotation,
        label: o.label,
        metaJson: o.metaJson,
      }))
    );
  }

  const floorplan = await floorplansRepo.getById(floorplanId);
  return NextResponse.json(
    jsonSuccess(
      { floorplan, message: "Piantina derivata creata; la struttura del template è stata copiata." },
      requestId
    )
  );
}
