import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";

/** Club roles allowed to edit floorplan objects (owner/manager only). */
const ALLOWED_ROLES = FLOORPLAN_CONFIG_ROLES;

type Params = { params: Promise<{ id: string }> };

/** GET /api/floorplans/:id/objects — list objects for a floorplan (any member can view). */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { id: floorplanId } = await params;
  const floorplan = await floorplansRepo.getById(floorplanId);
  if (!floorplan) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Piantina non trovata", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(floorplan.tenantId, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId),
      { status: 403 }
    );
  }

  const objects = await floorplanObjectsRepo.listByFloorplanId(floorplanId);
  return NextResponse.json(jsonSuccess(objects, requestId));
}

/** PUT /api/floorplans/:id/objects — replace operational objects; locked (template-derived) objects are preserved. */
export async function PUT(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { id: floorplanId } = await params;
  const floorplan = await floorplansRepo.getById(floorplanId);
  if (!floorplan) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Piantina non trovata", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(floorplan.tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono modificare gli oggetti", requestId),
      { status: 403 }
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

  const existing = await floorplanObjectsRepo.listByFloorplanId(floorplanId);
  const lockedObjects = existing.filter((o) => o.isLocked);
  const lockedIds = new Set(lockedObjects.map((o) => o.id));

  const arr = Array.isArray(body) ? body : [];
  const bodyObjects = arr.map((item: Record<string, unknown>) => {
    const id = typeof item.id === "string" ? item.id : crypto.randomUUID();
    const type = typeof item.type === "string" ? item.type : "RECT";
    const x = Number(item.x);
    const y = Number(item.y);
    const width = Number(item.width);
    const height = Number(item.height);
    return {
      id,
      type,
      isLocked: false as const,
      x: Number.isFinite(x) ? Math.round(x) : 0,
      y: Number.isFinite(y) ? Math.round(y) : 0,
      width: Number.isFinite(width) && width > 0 ? Math.round(width) : 50,
      height: Number.isFinite(height) && height > 0 ? Math.round(height) : 50,
      rotation: Number.isFinite(Number(item.rotation)) ? Math.round(Number(item.rotation)) : 0,
      label: item.label === undefined || item.label === null ? null : String(item.label),
      metaJson: item.metaJson === undefined || item.metaJson === null ? null : typeof item.metaJson === "string" ? item.metaJson : JSON.stringify(item.metaJson),
    };
  });

  const bodyIds = new Set(bodyObjects.map((o) => o.id));
  const lockedFromDb = lockedObjects.map((o) => ({
    id: o.id,
    type: o.type,
    isLocked: true as const,
    x: o.x,
    y: o.y,
    width: o.width,
    height: o.height,
    rotation: o.rotation,
    label: o.label,
    metaJson: o.metaJson,
  }));
  const unlockedFromBody = bodyObjects.filter((o) => !lockedIds.has(o.id));

  const finalObjects = [...lockedFromDb, ...unlockedFromBody];
  await floorplanObjectsRepo.replaceAllForFloorplan(floorplanId, floorplan.tenantId, finalObjects);
  const list = await floorplanObjectsRepo.listByFloorplanId(floorplanId);
  return NextResponse.json(jsonSuccess(list, requestId));
}
