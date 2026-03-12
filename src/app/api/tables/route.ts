import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";

/** Club roles allowed to create/update tables (owner/manager only). */
const ALLOWED_ROLES = FLOORPLAN_CONFIG_ROLES;

/** GET /api/tables?tenantId=... or ?floorplanId=... — list tables (any member can view). */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const tenantId = request.nextUrl.searchParams.get("tenantId");
  const floorplanId = request.nextUrl.searchParams.get("floorplanId");

  if (floorplanId) {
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
    const list = await venueTablesRepo.listByFloorplanId(floorplanId);
    return NextResponse.json(jsonSuccess(list, requestId));
  }

  if (!tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId or floorplanId is required", requestId),
      { status: 400 }
    );
  }

  const ctx = await requireMembership(tenantId, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato a questo spazio", requestId),
      { status: 403 }
    );
  }

  const list = await venueTablesRepo.listByTenantId(tenantId);
  return NextResponse.json(jsonSuccess(list, requestId));
}

/** POST /api/tables — create a table (owner/admin/manager). */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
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

  const { tenantId, floorplanId, floorplanObjectId, code, name, capacity, zone, sortOrder } = body;
  if (typeof tenantId !== "string" || typeof floorplanId !== "string" || typeof code !== "string") {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId, floorplanId and code are required", requestId),
      { status: 400 }
    );
  }

  const floorplan = await floorplansRepo.getById(floorplanId);
  if (!floorplan || floorplan.tenantId !== tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Piantina non trovata o non appartiene a questo club", requestId),
      { status: 400 }
    );
  }

  const ctx = await requireTenantRole(tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono creare tavoli", requestId),
      { status: 403 }
    );
  }

  const trimmedCode = code.trim();
  if (!trimmedCode) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Il codice tavolo è obbligatorio", requestId),
      { status: 400 }
    );
  }

  const existingCode = await venueTablesRepo.findByFloorplanIdAndCode(floorplanId, trimmedCode);
  if (existingCode) {
    return NextResponse.json(
      jsonErrorStructured("DUPLICATE_CODE", "Un tavolo con questo codice esiste già in questa piantina", requestId),
      { status: 409 }
    );
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const nameVal =
    name === undefined || name === null ? null : typeof name === "string" ? name.trim() || null : null;
  const capacityVal =
    capacity === undefined || capacity === null
      ? null
      : Number.isFinite(Number(capacity))
        ? Math.max(0, Math.round(Number(capacity)))
        : null;
  const zoneVal =
    zone === undefined || zone === null ? null : typeof zone === "string" ? zone.trim() || null : null;
  const sortOrderVal = Number.isFinite(Number(sortOrder)) ? Math.max(0, Math.round(Number(sortOrder))) : 0;
  const floorplanObjectIdVal =
    floorplanObjectId === undefined || floorplanObjectId === null || floorplanObjectId === ""
      ? null
      : typeof floorplanObjectId === "string"
        ? floorplanObjectId.trim() || null
        : null;

  await venueTablesRepo.create({
    id,
    tenantId,
    floorplanId,
    floorplanObjectId: floorplanObjectIdVal,
    code: trimmedCode,
    name: nameVal,
    capacity: capacityVal,
    zone: zoneVal,
    sortOrder: sortOrderVal,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });

  const row = await venueTablesRepo.getById(id);
  return NextResponse.json(
    jsonSuccess(
      row ?? {
        id,
        tenantId,
        floorplanId,
        floorplanObjectId: floorplanObjectIdVal,
        code: trimmedCode,
        name: nameVal,
        capacity: capacityVal,
        zone: zoneVal,
        sortOrder: sortOrderVal,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      requestId
    )
  );
}
