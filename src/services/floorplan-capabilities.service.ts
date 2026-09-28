import "server-only";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanRequestsRepo from "@/repos/floorplan-requests.repo";
import { requireFeature } from "@/modules/core/entitlements/entitlements.service";
import type { Floorplan, FloorplanObject, FloorplanRequest, VenueTable } from "@/db/schema";

/**
 * Dettaglio serata: la colonna «Piantina serata» (mappa + tavoli senza posizione) si mostra solo se la piantina
 * attiva ha contenuto sulla mappa — non basta un record `isActive` vuoto.
 */
export function isActiveFloorplanCanvasReadyForSerata(input: {
  floorplan: Floorplan | null;
  floorplanObjects: FloorplanObject[];
  floorplanTables: Pick<VenueTable, "floorplanObjectId">[];
}): boolean {
  if (!input.floorplan) return false;
  if (String(input.floorplan.backgroundImage ?? "").trim() !== "") return true;
  if (input.floorplanObjects.length > 0) return true;
  if (input.floorplanTables.some((t) => t.floorplanObjectId != null)) return true;
  return false;
}

export type FloorplanCapabilityState =
  | "NO_FLOORPLAN_NO_REQUEST"
  | "NO_FLOORPLAN_PENDING"
  | "NO_FLOORPLAN_APPROVED_WAITING_LAYOUT"
  | "NO_FLOORPLAN_REJECTED"
  | "FLOORPLAN_EXISTS";

export type FloorplanCapabilityInfo = {
  state: FloorplanCapabilityState;
  hasActiveFloorplan: boolean;
  latestRequest: FloorplanRequest | null;
};

/**
 * Minimal capability helper for Step 11:
 * - canUseFloorplanFeatures(tenantId) → true when the club has at least one active floorplan.
 */
export async function canUseFloorplanFeatures(tenantId: string): Promise<boolean> {
  // TS-1.1 (G-02): la feature di piano club.floorplan gata tutto, in aggiunta
  // alla presenza di una piantina attiva.
  const feature = await requireFeature(tenantId, "club.floorplan");
  if (!feature.ok) return false;
  const floorplans = await floorplansRepo.listByTenantId(tenantId);
  return floorplans.some((fp) => fp.isActive);
}

/**
 * Per-location capability helper for Step 11.5:
 * - canUseFloorplanFeaturesForLocation(tenantId, locationId) → true when the club has
 *   at least one active floorplan for that location.
 */
export async function canUseFloorplanFeaturesForLocation(
  tenantId: string,
  locationId: string
): Promise<boolean> {
  const feature = await requireFeature(tenantId, "club.floorplan");
  if (!feature.ok) return false;
  const floorplans = await floorplansRepo.listByLocationId(locationId);
  return floorplans.some((fp) => fp.tenantId === tenantId && fp.isActive);
}

/**
 * Resolve the floorplan/request capability state for a tenant, following the
 * Step 11 state model:
 *
 * 1. No floorplan + no request
 * 2. No floorplan + pending request
 * 3. No floorplan + approved request but layout not uploaded yet
 * 4. No floorplan + rejected request
 * 5. Floorplan exists
 */
export async function getFloorplanCapabilityForTenant(
  tenantId: string
): Promise<FloorplanCapabilityInfo> {
  const floorplans = await floorplansRepo.listByTenantId(tenantId);
  const hasActiveFloorplan = floorplans.some((fp) => fp.isActive);

  if (hasActiveFloorplan) {
    return {
      state: "FLOORPLAN_EXISTS",
      hasActiveFloorplan: true,
      latestRequest: null,
    };
  }

  const requests = await floorplanRequestsRepo.listByTenantId(tenantId);
  const latest = requests[0] ?? null;

  if (!latest) {
    return {
      state: "NO_FLOORPLAN_NO_REQUEST",
      hasActiveFloorplan: false,
      latestRequest: null,
    };
  }

  if (latest.status === "PENDING") {
    return {
      state: "NO_FLOORPLAN_PENDING",
      hasActiveFloorplan: false,
      latestRequest: latest,
    };
  }

  if (latest.status === "APPROVED") {
    const waitingLayout = !latest.createdFloorplanId;
    return {
      state: waitingLayout
        ? "NO_FLOORPLAN_APPROVED_WAITING_LAYOUT"
        : "FLOORPLAN_EXISTS",
      hasActiveFloorplan: false,
      latestRequest: latest,
    };
  }

  // status === "REJECTED"
  return {
    state: "NO_FLOORPLAN_REJECTED",
    hasActiveFloorplan: false,
    latestRequest: latest,
  };
}

