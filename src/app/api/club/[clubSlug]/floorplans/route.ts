import { NextResponse } from "next/server";
import { jsonSuccess } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as locationsRepo from "@/repos/locations.repo";

/**
 * GET /api/club/[clubSlug]/floorplans
 * List floorplans for the club. Tenant resolved from clubSlug.
 * Returns floorplans with locationName for each.
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  // Solo piantine attive: una unassign lato admin imposta is_active=0 sulle
  // floorplans rows ma non sempre le cancella → senza questo filtro restano
  // visibili lato club anche dopo essere state rimosse.
  const allFloorplans = await floorplansRepo.listByTenantId(ctx.tenant.id);
  const floorplans = allFloorplans.filter((fp) => fp.isActive);
  const locationIds = [...new Set(floorplans.map((fp) => fp.locationId))];
  const locations = await Promise.all(locationIds.map((id) => locationsRepo.getById(id)));
  const locationMap = new Map(locations.filter(Boolean).map((loc) => [loc!.id, loc!]));

  const list = floorplans.map((fp) => ({
    ...fp,
    locationName: locationMap.get(fp.locationId)?.name ?? fp.locationId,
  }));

  return NextResponse.json(jsonSuccess(list, ctx.requestId));
});
