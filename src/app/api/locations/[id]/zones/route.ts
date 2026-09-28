import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as locationsRepo from "@/repos/locations.repo";
import * as locationZonesRepo from "@/repos/location-zones.repo";
import { randomUUID } from "crypto";

const MANAGE_ROLES = ["owner", "admin", "manager"] as const;

/** GET /api/locations/:id/zones */
export const GET = withTenantRoute<{ id: string }>(
  {
    tenantFrom: "resolver",
    tenantResolver: async (_request, params) =>
      (await locationsRepo.getById(params.id))?.tenantId ?? null,
  },
  async (_request, ctx) => {
    const locationId = ctx.params.id;
    const rows = await locationZonesRepo.listByLocationId(locationId);
    return NextResponse.json(jsonSuccess({ zones: rows }, ctx.requestId));
  }
);

/** POST /api/locations/:id/zones — body { name: string } */
export const POST = withTenantRoute<{ id: string }>(
  {
    tenantFrom: "resolver",
    tenantResolver: async (_request, params) =>
      (await locationsRepo.getById(params.id))?.tenantId ?? null,
    roles: MANAGE_ROLES,
    roleMessage: "Solo owner, admin o manager possono gestire le zone",
  },
  async (request, ctx) => {
    const locationId = ctx.params.id;

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", ctx.requestId), { status: 400 });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 1 || name.length > 120) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Il nome zona deve essere tra 1 e 120 caratteri", ctx.requestId),
        { status: 400 }
      );
    }

    const dup = await locationZonesRepo.findByLocationAndNameInsensitive(locationId, name);
    if (dup) {
      return NextResponse.json(
        jsonErrorStructured("DUPLICATE_ZONE", "Esiste già una zona con questo nome per questa sede", ctx.requestId),
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    const id = randomUUID();
    const existing = await locationZonesRepo.listByLocationId(locationId);
    const maxOrder = existing.reduce((m, z) => Math.max(m, z.sortOrder), -1);

    await locationZonesRepo.createRow({
      id,
      tenantId: ctx.tenant.id,
      locationId,
      name,
      sortOrder: maxOrder + 1,
      createdAt: now,
      updatedAt: now,
    });

    const row = await locationZonesRepo.getById(id);
    return NextResponse.json(jsonSuccess({ zone: row }, ctx.requestId));
  }
);
