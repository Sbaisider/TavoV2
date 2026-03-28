import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as locationsRepo from "@/repos/locations.repo";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";
import { getFloorplanMapReadinessForLocation } from "@/services/floorplan-map-readiness.service";

/** Club roles allowed to create/update tables (owner/manager only). */
const ALLOWED_ROLES = FLOORPLAN_CONFIG_ROLES;

/**
 * GET /api/tables?tenantId=... [& locationId=...] | ?floorplanId=...
 * List tables: by tenant, by tenant+location, or by floorplan.
 */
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
  const locationId = request.nextUrl.searchParams.get("locationId");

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
      jsonErrorStructured("BAD_REQUEST", "tenantId (con o senza locationId) oppure floorplanId è obbligatorio", requestId),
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

  if (locationId) {
    const loc = await locationsRepo.getById(locationId);
    if (!loc || loc.tenantId !== tenantId) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Sede non trovata o non appartiene al club", requestId),
        { status: 400 }
      );
    }
    const list = await venueTablesRepo.listByTenantIdAndLocationId(tenantId, locationId);
    return NextResponse.json(jsonSuccess(list, requestId));
  }

  const list = await venueTablesRepo.listByTenantId(tenantId);
  return NextResponse.json(jsonSuccess(list, requestId));
}

/**
 * POST /api/tables — create a table.
 * Richiesti: tenantId, code. Opzionale: locationId, floorplanId, ecc.
 * Senza locationId né floorplanId: tavolo di club senza sede (location_id NULL).
 */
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

  const { tenantId, locationId: bodyLocationId, floorplanId: bodyFloorplanId, floorplanObjectId, code, name, capacity, zone, sortOrder } =
    body;

  if (typeof tenantId !== "string" || typeof code !== "string") {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId e code sono obbligatori", requestId),
      { status: 400 }
    );
  }

  const bodyLoc = typeof bodyLocationId === "string" ? bodyLocationId.trim() : "";
  const bodyFp = typeof bodyFloorplanId === "string" ? bodyFloorplanId.trim() : "";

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

  let resolvedLocationId: string | null;
  let resolvedFloorplanId: string | null;

  if (!bodyLoc && !bodyFp) {
    resolvedLocationId = null;
    resolvedFloorplanId = null;
  } else if (bodyFp) {
    const floorplan = await floorplansRepo.getById(bodyFp);
    if (!floorplan || floorplan.tenantId !== tenantId) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Piantina non trovata o non appartiene a questo club", requestId),
        { status: 400 }
      );
    }
    if (bodyLoc && bodyLoc !== floorplan.locationId) {
      return NextResponse.json(
        jsonErrorStructured(
          "BAD_REQUEST",
          "locationId non coincide con la sede della piantina indicata",
          requestId
        ),
        { status: 400 }
      );
    }
    resolvedLocationId = floorplan.locationId;
    resolvedFloorplanId = bodyFp;
  } else {
    const loc = await locationsRepo.getById(bodyLoc);
    if (!loc || loc.tenantId !== tenantId) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Sede non trovata o non appartiene a questo club", requestId),
        { status: 400 }
      );
    }
    resolvedLocationId = loc.id;
    resolvedFloorplanId = null;
  }

  if (resolvedLocationId === null) {
    const dupClub = await venueTablesRepo.findByTenantIdNullLocationAndCode(tenantId, trimmedCode);
    if (dupClub) {
      return NextResponse.json(
        jsonErrorStructured(
          "DUPLICATE_CODE",
          "Un tavolo con questo codice esiste già tra i tavoli senza sede",
          requestId
        ),
        { status: 409 }
      );
    }
  } else {
    const dupLoc = await venueTablesRepo.findByTenantIdLocationIdAndCode(
      tenantId,
      resolvedLocationId,
      trimmedCode
    );
    if (dupLoc) {
      return NextResponse.json(
        jsonErrorStructured(
          "DUPLICATE_CODE",
          "Un tavolo con questo codice esiste già per questa sede",
          requestId
        ),
        { status: 409 }
      );
    }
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

  if (resolvedLocationId === null && floorplanObjectIdVal) {
    return NextResponse.json(
      jsonErrorStructured(
        "BAD_REQUEST",
        "Tavolo senza sede: non usare floorplanObjectId",
        requestId
      ),
      { status: 400 }
    );
  }

  if (!floorplanObjectIdVal && resolvedLocationId !== null) {
    const readiness = await getFloorplanMapReadinessForLocation(tenantId, resolvedLocationId);
    if (readiness.mapEnabled) {
      return NextResponse.json(
        jsonErrorStructured(
          "TABLE_CREATION_BLOCKED_MAP_ACTIVE",
          "Creazione manuale bloccata: la mappa è già attiva e coerente su questa sede. Usa i tavoli canonici della piantina assegnata.",
          requestId,
          {
            locationId: resolvedLocationId,
            reason: readiness.reasonMessage,
            reasons: readiness.reasons,
          }
        ),
        { status: 409 }
      );
    }
  }

  await venueTablesRepo.create({
    id,
    tenantId,
    locationId: resolvedLocationId,
    floorplanId: resolvedFloorplanId,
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
        locationId: resolvedLocationId,
        floorplanId: resolvedFloorplanId,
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
