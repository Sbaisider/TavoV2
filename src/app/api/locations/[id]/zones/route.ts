import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as locationsRepo from "@/repos/locations.repo";
import * as locationZonesRepo from "@/repos/location-zones.repo";
import { randomUUID } from "crypto";

const MANAGE_ROLES = ["owner", "admin", "manager"] as const;

type Params = { params: Promise<{ id: string }> };

/** GET /api/locations/:id/zones */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const { id: locationId } = await params;
  const location = await locationsRepo.getById(locationId);
  if (!location) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Sede non trovata", requestId), { status: 404 });
  }

  const ctx = await requireMembership(location.tenantId, auth.session);
  if (!ctx) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId), { status: 403 });
  }

  const rows = await locationZonesRepo.listByLocationId(locationId);
  return NextResponse.json(jsonSuccess({ zones: rows }, requestId));
}

/** POST /api/locations/:id/zones — body { name: string } */
export async function POST(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const { id: locationId } = await params;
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

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId), { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 1 || name.length > 120) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Il nome zona deve essere tra 1 e 120 caratteri", requestId),
      { status: 400 }
    );
  }

  const dup = await locationZonesRepo.findByLocationAndNameInsensitive(locationId, name);
  if (dup) {
    return NextResponse.json(
      jsonErrorStructured("DUPLICATE_ZONE", "Esiste già una zona con questo nome per questa sede", requestId),
      { status: 409 }
    );
  }

  const now = new Date().toISOString();
  const id = randomUUID();
  const existing = await locationZonesRepo.listByLocationId(locationId);
  const maxOrder = existing.reduce((m, z) => Math.max(m, z.sortOrder), -1);

  await locationZonesRepo.createRow({
    id,
    tenantId: location.tenantId,
    locationId,
    name,
    sortOrder: maxOrder + 1,
    createdAt: now,
    updatedAt: now,
  });

  const row = await locationZonesRepo.getById(id);
  return NextResponse.json(jsonSuccess({ zone: row }, requestId));
}
