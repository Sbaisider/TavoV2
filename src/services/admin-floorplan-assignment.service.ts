import { sqliteDb } from "@/db";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as locationsRepo from "@/repos/locations.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";

export const ADMIN_ASSIGNMENT_CODES = {
  CLUB_NOT_FOUND: "CLUB_NOT_FOUND",
  LOCATION_NOT_FOUND: "LOCATION_NOT_FOUND",
  LAYOUT_NOT_FOUND: "LAYOUT_NOT_FOUND",
  LOCATION_NOT_IN_CLUB: "LOCATION_NOT_IN_CLUB",
  LAYOUT_NOT_IN_CLUB: "LAYOUT_NOT_IN_CLUB",
  LAYOUT_LOCATION_MISMATCH: "LAYOUT_LOCATION_MISMATCH",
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
    layoutId: string | null;
    layoutName: string | null;
  };
};

export type ClubLayoutOption = {
  id: string;
  name: string;
  locationId: string;
  locationName: string | null;
  isActive: boolean;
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

  const [locations, floorplans] = await Promise.all([
    locationsRepo.listByTenantId(club.id),
    floorplansRepo.listByTenantId(club.id),
  ]);

  const layouts: ClubLayoutOption[] = floorplans.map((fp) => {
    const loc = locations.find((l) => l.id === fp.locationId);
    return {
      id: fp.id,
      name: fp.name,
      locationId: fp.locationId,
      locationName: loc?.name ?? null,
      isActive: !!fp.isActive,
    };
  });

  const locationRows: ClubLocationAssignmentRow[] = locations.map((loc) => {
    const assigned = floorplans.find((fp) => fp.locationId === loc.id && fp.isActive) ?? null;
    return {
      id: loc.id,
      name: loc.name,
      assignment: {
        status: assigned ? "assigned" : "not_assigned",
        layoutId: assigned?.id ?? null,
        layoutName: assigned?.name ?? null,
      },
    };
  });

  return {
    ok: true,
    snapshot: {
      club: { id: club.id, slug: club.slug, name: club.name },
      locations: locationRows,
      layouts,
    },
  };
}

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

  const [location, layout] = await Promise.all([
    locationsRepo.getById(input.locationId),
    floorplansRepo.getById(input.layoutId),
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
  if (!layout) {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.LAYOUT_NOT_FOUND,
      message: "Layout non trovato",
    };
  }
  if (layout.tenantId !== club.id) {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.LAYOUT_NOT_IN_CLUB,
      message: "Il layout non appartiene al club selezionato",
    };
  }
  if (layout.locationId !== location.id) {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.LAYOUT_LOCATION_MISMATCH,
      message:
        "Il layout selezionato appartiene a una sede diversa. Seleziona un layout della stessa sede.",
    };
  }

  const now = new Date().toISOString();
  try {
    sqliteDb.transaction(() => {
      sqliteDb
        .prepare(
          `UPDATE floorplans SET is_active = 0, updated_at = ? WHERE tenant_id = ? AND location_id = ?`
        )
        .run(now, club.id, location.id);
      sqliteDb
        .prepare(`UPDATE floorplans SET is_active = 1, updated_at = ? WHERE id = ?`)
        .run(now, layout.id);
    })();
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
      layoutId: layout.id,
      status: "assigned",
      layoutName: layout.name,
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

  const now = new Date().toISOString();
  try {
    sqliteDb.transaction(() => {
      sqliteDb
        .prepare(
          `UPDATE floorplans SET is_active = 0, updated_at = ? WHERE tenant_id = ? AND location_id = ?`
        )
        .run(now, club.id, location.id);
    })();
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
