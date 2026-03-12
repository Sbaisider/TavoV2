import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as floorplansRepo from "@/repos/floorplans.repo";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";

/** Club roles allowed to update floorplans (owner/manager only). */
const ALLOWED_ROLES = FLOORPLAN_CONFIG_ROLES;

type Params = { params: Promise<{ id: string }> };

/** GET /api/floorplans/:id — get a single floorplan (any member can view). */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { id } = await params;
  const floorplan = await floorplansRepo.getById(id);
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

  return NextResponse.json(jsonSuccess(floorplan, requestId));
}

/** PATCH /api/floorplans/:id — update a floorplan (owner/admin/manager). */
export async function PATCH(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { id } = await params;
  const floorplan = await floorplansRepo.getById(id);
  if (!floorplan) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Piantina non trovata", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(floorplan.tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono modificare piantine", requestId),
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

  const updates: floorplansRepo.UpdateFloorplan = { updatedAt: new Date().toISOString() };

  if (body.name !== undefined && typeof body.name === "string") {
    updates.name = body.name.trim();
  }
  if (body.version !== undefined && typeof body.version === "string") {
    updates.version = body.version.trim() || floorplan.version;
  }
  if (body.width !== undefined) {
    const w = Number(body.width);
    if (Number.isFinite(w) && w >= 1 && w <= 10000) updates.width = Math.round(w);
  }
  if (body.height !== undefined) {
    const h = Number(body.height);
    if (Number.isFinite(h) && h >= 1 && h <= 10000) updates.height = Math.round(h);
  }
  if (body.backgroundImage !== undefined) {
    updates.backgroundImage =
      body.backgroundImage === null || body.backgroundImage === ""
        ? null
        : typeof body.backgroundImage === "string"
          ? body.backgroundImage.trim() || null
          : null;
  }
  if (body.isActive !== undefined) {
    updates.isActive = Boolean(body.isActive);
  }

  await floorplansRepo.update(id, updates);
  const updated = await floorplansRepo.getById(id);
  return NextResponse.json(jsonSuccess(updated ?? floorplan, requestId));
}
