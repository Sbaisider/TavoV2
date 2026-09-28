import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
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
export const GET = withTenantRoute(
  {
    tenantFrom: "resolver",
    // Tenant dalla query (tenantId) oppure derivato dalla piantina (floorplanId),
    // con la stessa precedenza della route originale: floorplanId vince.
    tenantResolver: async (request) => {
      const floorplanId = request.nextUrl.searchParams.get("floorplanId");
      if (floorplanId) return (await floorplansRepo.getById(floorplanId))?.tenantId ?? null;
      return request.nextUrl.searchParams.get("tenantId");
    },
  },
  async (request, ctx) => {
    const floorplanId = request.nextUrl.searchParams.get("floorplanId");
    const locationId = request.nextUrl.searchParams.get("locationId");

    if (floorplanId) {
      const list = await venueTablesRepo.listByFloorplanId(floorplanId);
      return NextResponse.json(jsonSuccess(list, ctx.requestId));
    }

    if (locationId) {
      const loc = await locationsRepo.getById(locationId);
      if (!loc || loc.tenantId !== ctx.tenant.id) {
        return NextResponse.json(
          jsonErrorStructured("BAD_REQUEST", "Sede non trovata o non appartiene al club", ctx.requestId),
          { status: 400 }
        );
      }
      const list = await venueTablesRepo.listByTenantIdAndLocationId(ctx.tenant.id, locationId);
      return NextResponse.json(jsonSuccess(list, ctx.requestId));
    }

    const list = await venueTablesRepo.listByTenantId(ctx.tenant.id);
    return NextResponse.json(jsonSuccess(list, ctx.requestId));
  }
);

/**
 * POST /api/tables — create a table.
 * Richiesti: tenantId, code. Opzionale: locationId, floorplanId, ecc.
 * Senza locationId né floorplanId: tavolo di club senza sede (location_id NULL).
 */
export const POST = withTenantRoute(
  {
    tenantFrom: "body",
    roles: ALLOWED_ROLES,
    roleMessage: "Solo owner o manager possono creare tavoli",
  },
  async (request, ctx) => {
    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", ctx.requestId),
        { status: 400 }
      );
    }

    const { locationId: bodyLocationId, floorplanId: bodyFloorplanId, floorplanObjectId, code, name, capacity, zone, sortOrder } =
      body;

    if (typeof code !== "string") {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "tenantId e code sono obbligatori", ctx.requestId),
        { status: 400 }
      );
    }

    const bodyLoc = typeof bodyLocationId === "string" ? bodyLocationId.trim() : "";
    const bodyFp = typeof bodyFloorplanId === "string" ? bodyFloorplanId.trim() : "";

    const trimmedCode = code.trim();
    if (!trimmedCode) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Il codice tavolo è obbligatorio", ctx.requestId),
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
      if (!floorplan || floorplan.tenantId !== ctx.tenant.id) {
        return NextResponse.json(
          jsonErrorStructured("BAD_REQUEST", "Piantina non trovata o non appartiene a questo club", ctx.requestId),
          { status: 400 }
        );
      }
      if (bodyLoc && bodyLoc !== floorplan.locationId) {
        return NextResponse.json(
          jsonErrorStructured(
            "BAD_REQUEST",
            "locationId non coincide con la sede della piantina indicata",
            ctx.requestId
          ),
          { status: 400 }
        );
      }
      resolvedLocationId = floorplan.locationId;
      resolvedFloorplanId = bodyFp;
    } else {
      const loc = await locationsRepo.getById(bodyLoc);
      if (!loc || loc.tenantId !== ctx.tenant.id) {
        return NextResponse.json(
          jsonErrorStructured("BAD_REQUEST", "Sede non trovata o non appartiene a questo club", ctx.requestId),
          { status: 400 }
        );
      }
      resolvedLocationId = loc.id;
      resolvedFloorplanId = null;
    }

    if (resolvedLocationId === null) {
      const dupClub = await venueTablesRepo.findByTenantIdNullLocationAndCode(ctx.tenant.id, trimmedCode);
      if (dupClub) {
        return NextResponse.json(
          jsonErrorStructured(
            "DUPLICATE_CODE",
            "Un tavolo con questo codice esiste già tra i tavoli senza sede",
            ctx.requestId
          ),
          { status: 409 }
        );
      }
    } else {
      const dupLoc = await venueTablesRepo.findByTenantIdLocationIdAndCode(
        ctx.tenant.id,
        resolvedLocationId,
        trimmedCode
      );
      if (dupLoc) {
        return NextResponse.json(
          jsonErrorStructured(
            "DUPLICATE_CODE",
            "Un tavolo con questo codice esiste già per questa sede",
            ctx.requestId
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
          ctx.requestId
        ),
        { status: 400 }
      );
    }

    if (!floorplanObjectIdVal && resolvedLocationId !== null) {
      const readiness = await getFloorplanMapReadinessForLocation(ctx.tenant.id, resolvedLocationId);
      if (readiness.mapEnabled) {
        return NextResponse.json(
          jsonErrorStructured(
            "TABLE_CREATION_BLOCKED_MAP_ACTIVE",
            "Creazione manuale bloccata: la mappa è già attiva e coerente su questa sede. Usa i tavoli canonici della piantina assegnata.",
            ctx.requestId,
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
      tenantId: ctx.tenant.id,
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
          tenantId: ctx.tenant.id,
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
        ctx.requestId
      )
    );
  }
);
