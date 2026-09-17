import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import { requireMembership } from "@/lib/rbac";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import { syncOperationalTablesFromAssignedLayout } from "@/services/floorplan-materialization.service";
import { purgeStaleEventTableLiveRowsForTenant } from "@/services/event-table-live-integrity.service";

type Params = { params: Promise<{ id: string }> };

/** GET /api/floorplans/:id/objects — list objects for a floorplan (any member can view). */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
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
  const auth = await requireFreshAuth(request);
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

  const admin = await requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(
      jsonErrorStructured(
        "FORBIDDEN",
        "Solo platform admin possono modificare gli oggetti della piantina",
        requestId
      ),
      { status: admin.status }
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
  /**
   * Hardened behavior:
   * when editing an already assigned/active floorplan, resync operational tables in-place.
   * This preserves existing venue_table ids where possible and detaches removed ones if they have refs.
   */
  if (floorplan.isActive) {
    syncOperationalTablesFromAssignedLayout({
      tenantId: floorplan.tenantId,
      locationId: floorplan.locationId,
      layoutId: floorplan.id,
    });
    /* [ALLOWED_EXCEPTION · admin+recovery] docs/event-table-live-exceptions-policy.md
     * Consentito: purge post-sync su tenant della piantina. Limiti: solo admin platform + isActive.
     * [SUSPECT_EXCEPTION → Task 4] esito purge non in risposta JSON (osservabilità / audit). */
    await purgeStaleEventTableLiveRowsForTenant(floorplan.tenantId);
  }
  const list = await floorplanObjectsRepo.listByFloorplanId(floorplanId);
  return NextResponse.json(jsonSuccess(list, requestId));
}
