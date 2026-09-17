import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as locationsRepo from "@/repos/locations.repo";

/**
 * GET /api/club/[clubSlug]/floorplans
 * List floorplans for the club. Tenant resolved from clubSlug.
 * Returns floorplans with locationName for each.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId),
      { status: 403 }
    );
  }

  // Solo piantine attive: una unassign lato admin imposta is_active=0 sulle
  // floorplans rows ma non sempre le cancella → senza questo filtro restano
  // visibili lato club anche dopo essere state rimosse.
  const allFloorplans = await floorplansRepo.listByTenantId(tenant.id);
  const floorplans = allFloorplans.filter((fp) => fp.isActive);
  const locationIds = [...new Set(floorplans.map((fp) => fp.locationId))];
  const locations = await Promise.all(locationIds.map((id) => locationsRepo.getById(id)));
  const locationMap = new Map(locations.filter(Boolean).map((loc) => [loc!.id, loc!]));

  const list = floorplans.map((fp) => ({
    ...fp,
    locationName: locationMap.get(fp.locationId)?.name ?? fp.locationId,
  }));

  return NextResponse.json(jsonSuccess(list, requestId));
}
