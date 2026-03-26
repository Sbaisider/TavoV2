import * as tenantsRepo from "@/repos/tenants.repo";
import * as locationsRepo from "@/repos/locations.repo";
import * as globalFloorplanLayoutsRepo from "@/repos/global-floorplan-layouts.repo";
import * as floorplanAssignmentsRepo from "@/repos/floorplan-assignments.repo";
import {
  materializeGlobalLayoutSnapshot,
  unassignAndRemoveSnapshot,
} from "@/services/global-floorplan-materialization.service";

export const ADMIN_ASSIGNMENT_CODES = {
  CLUB_NOT_FOUND: "CLUB_NOT_FOUND",
  LOCATION_NOT_FOUND: "LOCATION_NOT_FOUND",
  LAYOUT_NOT_FOUND: "LAYOUT_NOT_FOUND",
  LOCATION_NOT_IN_CLUB: "LOCATION_NOT_IN_CLUB",
  ASSIGNMENT_FAILED: "ASSIGNMENT_FAILED",
} as const;

export type AdminAssignmentCode =
  (typeof ADMIN_ASSIGNMENT_CODES)[keyof typeof ADMIN_ASSIGNMENT_CODES];

export type AssignmentStatus = "assigned" | "not_assigned";

export type ClubLocationAssignmentRow = {
  id: string;
  name: string;
  assignment: {
    status: AssignmentStatus;
    /** Global library layout id */
    layoutId: string | null;
    layoutName: string | null;
    sourceLayoutUpdatedAt: string | null;
    materializedFloorplanId: string | null;
  };
};

/** All reusable global layouts (same list for every sede). */
export type ClubLayoutOption = {
  id: string;
  name: string;
};

export type ClubAssignmentsSnapshot = {
  club: { id: string; slug: string; name: string };
  locations: ClubLocationAssignmentRow[];
  layouts: ClubLayoutOption[];
};

export async function listClubsWithLocationsAndAssignments(): Promise<
  { id: string; slug: string; name: string }[]
> {
  const clubs = await tenantsRepo.listClubs();
  return clubs.map((c) => ({ id: c.id, slug: c.slug, name: c.name }));
}

export async function listLocationsForClub(
  clubSlug: string
): Promise<
  | { ok: true; snapshot: ClubAssignmentsSnapshot }
  | { ok: false; code: AdminAssignmentCode; message: string }
> {
  const club = await tenantsRepo.findBySlug(clubSlug);
  if (!club || club.type !== "club") {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.CLUB_NOT_FOUND,
      message: "Club non trovato",
    };
  }

  const [locations, globalLayouts, assigns] = await Promise.all([
    locationsRepo.listByTenantId(club.id),
    globalFloorplanLayoutsRepo.listAll(),
    floorplanAssignmentsRepo.listByTenantId(club.id),
  ]);

  const layoutById = new Map(globalLayouts.map((g) => [g.id, g]));

  const locationRows: ClubLocationAssignmentRow[] = locations.map((loc) => {
    const row = assigns.find((a) => a.locationId === loc.id) ?? null;
    const g =
      row?.isActive && row.layoutId ? (layoutById.get(row.layoutId) ?? null) : null;
    return {
      id: loc.id,
      name: loc.name,
      assignment: {
        status: g ? "assigned" : "not_assigned",
        layoutId: row?.isActive && row.layoutId ? row.layoutId : null,
        layoutName: g?.name ?? null,
        sourceLayoutUpdatedAt: row?.sourceLayoutUpdatedAt ?? null,
        materializedFloorplanId: row?.materializedFloorplanId ?? null,
      },
    };
  });

  const layouts: ClubLayoutOption[] = globalLayouts.map((g) => ({
    id: g.id,
    name: g.name,
  }));

  return {
    ok: true,
    snapshot: {
      club: { id: club.id, slug: club.slug, name: club.name },
      locations: locationRows,
      layouts,
    },
  };
}

/**
 * Assign a global library layout to a club location: updates floorplan_assignments,
 * materializes one operational floorplan + structural objects for that sede.
 * `layoutId` is global_floorplan_layouts.id (not floorplans.id).
 */
export async function assignLayoutToLocation(input: {
  clubSlug: string;
  locationId: string;
  layoutId: string;
}): Promise<
  | {
      ok: true;
      assignment: {
        locationId: string;
        layoutId: string;
        status: AssignmentStatus;
        layoutName: string;
        locationName: string;
        clubName: string;
      };
    }
  | { ok: false; code: AdminAssignmentCode; message: string }
> {
  const club = await tenantsRepo.findBySlug(input.clubSlug);
  if (!club || club.type !== "club") {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.CLUB_NOT_FOUND,
      message: "Club non trovato",
    };
  }

  const [location, globalLayout] = await Promise.all([
    locationsRepo.getById(input.locationId),
    globalFloorplanLayoutsRepo.getById(input.layoutId),
  ]);

  if (!location) {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.LOCATION_NOT_FOUND,
      message: "Sede non trovata",
    };
  }
  if (location.tenantId !== club.id) {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.LOCATION_NOT_IN_CLUB,
      message: "La sede non appartiene al club selezionato",
    };
  }
  if (!globalLayout) {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.LAYOUT_NOT_FOUND,
      message: "Layout globale non trovato",
    };
  }

  try {
    await materializeGlobalLayoutSnapshot({
      tenantId: club.id,
      locationId: location.id,
      layoutId: globalLayout.id,
    });
  } catch {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.ASSIGNMENT_FAILED,
      message: "Operazione non riuscita. Riprova.",
    };
  }

  return {
    ok: true,
    assignment: {
      locationId: location.id,
      layoutId: globalLayout.id,
      status: "assigned",
      layoutName: globalLayout.name,
      locationName: location.name,
      clubName: club.name,
    },
  };
}

export async function unassignLayoutFromLocation(input: {
  clubSlug: string;
  locationId: string;
}): Promise<
  | {
      ok: true;
      assignment: {
        locationId: string;
        layoutId: null;
        status: AssignmentStatus;
        locationName: string;
        clubName: string;
      };
    }
  | { ok: false; code: AdminAssignmentCode; message: string }
> {
  const club = await tenantsRepo.findBySlug(input.clubSlug);
  if (!club || club.type !== "club") {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.CLUB_NOT_FOUND,
      message: "Club non trovato",
    };
  }

  const location = await locationsRepo.getById(input.locationId);
  if (!location) {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.LOCATION_NOT_FOUND,
      message: "Sede non trovata",
    };
  }
  if (location.tenantId !== club.id) {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.LOCATION_NOT_IN_CLUB,
      message: "La sede non appartiene al club selezionato",
    };
  }

  try {
    await unassignAndRemoveSnapshot({ tenantId: club.id, locationId: location.id });
  } catch {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.ASSIGNMENT_FAILED,
      message: "Operazione non riuscita. Riprova.",
    };
  }

  return {
    ok: true,
    assignment: {
      locationId: location.id,
      layoutId: null,
      status: "not_assigned",
      locationName: location.name,
      clubName: club.name,
    },
  };
}
