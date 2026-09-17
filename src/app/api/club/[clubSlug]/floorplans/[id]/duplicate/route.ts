import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";

type Params = { params: Promise<{ clubSlug: string; id: string }> };

/**
 * POST /api/club/[clubSlug]/floorplans/[id]/duplicate
 * Duplicate a floorplan: new floorplan with source_template_id = null (fully independent).
 * Copies floorplan_objects (new ids, preserve isLocked) and venue_tables (new ids, new floorplan_object_id mapping).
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

  const { clubSlug, id: sourceFloorplanId } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const admin = await requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Solo platform admin possono duplicare piantine",
        requestId
      ),
      { status: admin.status }
    );
  }

  const source = await floorplansRepo.getByIdAndTenantId(sourceFloorplanId, tenant.id);
  if (!source) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Piantina non trovata", requestId),
      { status: 404 }
    );
  }

  let body: { name?: string } = {};
  try {
    body = await request.json().catch(() => ({}));
  } catch {
    // optional body
  }
  const newName = typeof body.name === "string" && body.name.trim()
    ? body.name.trim()
    : `${source.name} (copia)`;

  const now = new Date().toISOString();
  const newFloorplanId = crypto.randomUUID();
  await floorplansRepo.create({
    id: newFloorplanId,
    tenantId: source.tenantId,
    locationId: source.locationId,
    sourceTemplateId: null,
    name: newName,
    version: source.version,
    width: source.width,
    height: source.height,
    backgroundImage: source.backgroundImage,
    isActive: source.isActive,
    createdAt: now,
    updatedAt: now,
  });

  const objects = await floorplanObjectsRepo.listByFloorplanId(sourceFloorplanId);
  const oldToNewObjectId = new Map<string, string>();
  const newObjects = objects.map((o) => {
    const newId = crypto.randomUUID();
    oldToNewObjectId.set(o.id, newId);
    return {
      id: newId,
      type: o.type,
      isLocked: o.isLocked,
      x: o.x,
      y: o.y,
      width: o.width,
      height: o.height,
      rotation: o.rotation,
      label: o.label,
      metaJson: o.metaJson,
    };
  });

  if (newObjects.length > 0) {
    await floorplanObjectsRepo.replaceAllForFloorplan(newFloorplanId, tenant.id, newObjects);
  }

  const tables = await venueTablesRepo.listByFloorplanId(sourceFloorplanId);
  for (const t of tables) {
    const newTableId = crypto.randomUUID();
    const newObjectId = t.floorplanObjectId ? oldToNewObjectId.get(t.floorplanObjectId) ?? null : null;
    await venueTablesRepo.create({
      id: newTableId,
      tenantId: tenant.id,
      locationId: source.locationId,
      floorplanId: newFloorplanId,
      floorplanObjectId: newObjectId,
      code: t.code,
      name: t.name,
      capacity: t.capacity,
      zone: t.zone,
      sortOrder: t.sortOrder,
      isActive: t.isActive,
      createdAt: now,
      updatedAt: now,
    });
  }

  const floorplan = await floorplansRepo.getById(newFloorplanId);
  return NextResponse.json(
    jsonSuccess({ floorplan, message: "Piantina duplicata." }, requestId)
  );
}
