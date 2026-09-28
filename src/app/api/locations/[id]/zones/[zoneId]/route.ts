import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as locationsRepo from "@/repos/locations.repo";
import * as locationZonesRepo from "@/repos/location-zones.repo";

const MANAGE_ROLES = ["owner", "admin", "manager"] as const;

/** PATCH /api/locations/:id/zones/:zoneId — body { name?: string } */
export const PATCH = withTenantRoute<{ id: string; zoneId: string }>(
  {
    tenantFrom: "resolver",
    tenantResolver: async (_request, params) =>
      (await locationsRepo.getById(params.id))?.tenantId ?? null,
    roles: MANAGE_ROLES,
    roleMessage: "Solo owner, admin o manager possono gestire le zone",
  },
  async (request, ctx) => {
    const { id: locationId, zoneId } = ctx.params;

    const zone = await locationZonesRepo.assertZoneBelongsToTenant(zoneId, ctx.tenant.id);
    if (!zone || zone.locationId !== locationId) {
      return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Zona non trovata", ctx.requestId), { status: 404 });
    }

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", ctx.requestId), { status: 400 });
    }

    if (body.name === undefined) {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Campo name richiesto", ctx.requestId), { status: 400 });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 1 || name.length > 120) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Il nome zona deve essere tra 1 e 120 caratteri", ctx.requestId),
        { status: 400 }
      );
    }

    const dup = await locationZonesRepo.findByLocationAndNameInsensitive(locationId, name);
    if (dup && dup.id !== zoneId) {
      return NextResponse.json(
        jsonErrorStructured("DUPLICATE_ZONE", "Esiste già una zona con questo nome per questa sede", ctx.requestId),
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    await locationZonesRepo.updateRow(zoneId, { name, updatedAt: now });
    const updated = await locationZonesRepo.getById(zoneId);
    return NextResponse.json(jsonSuccess({ zone: updated }, ctx.requestId));
  }
);

/** DELETE /api/locations/:id/zones/:zoneId */
export const DELETE = withTenantRoute<{ id: string; zoneId: string }>(
  {
    tenantFrom: "resolver",
    tenantResolver: async (_request, params) =>
      (await locationsRepo.getById(params.id))?.tenantId ?? null,
    roles: MANAGE_ROLES,
    roleMessage: "Solo owner, admin o manager possono gestire le zone",
  },
  async (_request, ctx) => {
    const { id: locationId, zoneId } = ctx.params;

    const zone = await locationZonesRepo.assertZoneBelongsToTenant(zoneId, ctx.tenant.id);
    if (!zone || zone.locationId !== locationId) {
      return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Zona non trovata", ctx.requestId), { status: 404 });
    }

    await locationZonesRepo.deleteById(zoneId);
    return NextResponse.json(jsonSuccess({ deleted: true }, ctx.requestId));
  }
);
