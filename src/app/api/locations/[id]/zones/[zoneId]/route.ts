import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireTenantRole } from "@/lib/rbac";
import * as locationsRepo from "@/repos/locations.repo";
import * as locationZonesRepo from "@/repos/location-zones.repo";

const MANAGE_ROLES = ["owner", "admin", "manager"] as const;

type Params = { params: Promise<{ id: string; zoneId: string }> };

/** PATCH /api/locations/:id/zones/:zoneId — body { name?: string } */
export async function PATCH(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const { id: locationId, zoneId } = await params;
  const location = await locationsRepo.getById(locationId);
  if (!location) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Sede non trovata", requestId), { status: 404 });
  }

  const ctx = await requireTenantRole(location.tenantId, auth.session, MANAGE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono gestire le zone", requestId),
      { status: 403 }
    );
  }

  const zone = await locationZonesRepo.assertZoneBelongsToTenant(zoneId, location.tenantId);
  if (!zone || zone.locationId !== locationId) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Zona non trovata", requestId), { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId), { status: 400 });
  }

  if (body.name === undefined) {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Campo name richiesto", requestId), { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 1 || name.length > 120) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Il nome zona deve essere tra 1 e 120 caratteri", requestId),
      { status: 400 }
    );
  }

  const dup = await locationZonesRepo.findByLocationAndNameInsensitive(locationId, name);
  if (dup && dup.id !== zoneId) {
    return NextResponse.json(
      jsonErrorStructured("DUPLICATE_ZONE", "Esiste già una zona con questo nome per questa sede", requestId),
      { status: 409 }
    );
  }

  const now = new Date().toISOString();
  await locationZonesRepo.updateRow(zoneId, { name, updatedAt: now });
  const updated = await locationZonesRepo.getById(zoneId);
  return NextResponse.json(jsonSuccess({ zone: updated }, requestId));
}

/** DELETE /api/locations/:id/zones/:zoneId */
export async function DELETE(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const { id: locationId, zoneId } = await params;
  const location = await locationsRepo.getById(locationId);
  if (!location) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Sede non trovata", requestId), { status: 404 });
  }

  const ctx = await requireTenantRole(location.tenantId, auth.session, MANAGE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono gestire le zone", requestId),
      { status: 403 }
    );
  }

  const zone = await locationZonesRepo.assertZoneBelongsToTenant(zoneId, location.tenantId);
  if (!zone || zone.locationId !== locationId) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Zona non trovata", requestId), { status: 404 });
  }

  await locationZonesRepo.deleteById(zoneId);
  return NextResponse.json(jsonSuccess({ deleted: true }, requestId));
}
