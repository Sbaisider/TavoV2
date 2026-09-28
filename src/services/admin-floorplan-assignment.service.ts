import "server-only";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as locationsRepo from "@/repos/locations.repo";
import * as globalFloorplanLayoutsRepo from "@/repos/global-floorplan-layouts.repo";
import * as floorplanAssignmentsRepo from "@/repos/floorplan-assignments.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import {
  materializeGlobalLayoutSnapshot,
  unassignAndRemoveSnapshot,
} from "@/services/global-floorplan-materialization.service";
import { clearMaterializedOperationalTablesForLocation } from "@/services/floorplan-materialization.service";
import { getActiveEventForTenant } from "@/lib/active-event";

export const ADMIN_ASSIGNMENT_CODES = {
  CLUB_NOT_FOUND: "CLUB_NOT_FOUND",
  LOCATION_NOT_FOUND: "LOCATION_NOT_FOUND",
  LAYOUT_NOT_FOUND: "LAYOUT_NOT_FOUND",
  LOCATION_NOT_IN_CLUB: "LOCATION_NOT_IN_CLUB",
  ASSIGNMENT_FAILED: "ASSIGNMENT_FAILED",
  /** La sede ha una serata aperta: modificare la piantina la destabilizzerebbe in corsa. */
  EVENT_OPEN: "EVENT_OPEN",
} as const;

/**
 * Guard #3 (bridge, Opzione A): vieta ASSIGN/REASSIGN piantina se la sede ha una serata
 * APERTA (sostituire la piantina sotto una serata live la destabilizza). NON si applica
 * all'unassign, che è una rimozione sicura consentita anche a serata avviata.
 * Il vincolo "1 serata aperta per tenant" garantisce al più un evento open; blocca solo
 * se quell'evento è proprio su questa sede. Ritorna null se via libera.
 */
async function openEventOnLocationFailure(
  tenantId: string,
  locationId: string
): Promise<{ ok: false; code: AdminAssignmentCode; message: string } | null> {
  const openEvent = await getActiveEventForTenant(tenantId);
  if (openEvent && openEvent.locationId === locationId) {
    return {
      ok: false,
      code: ADMIN_ASSIGNMENT_CODES.EVENT_OPEN,
      message:
        "La sede ha una serata aperta. Chiudi la serata prima di assegnare o rimuovere la piantina.",
    };
  }
  return null;
}

export type AdminAssignmentCode =
  (typeof ADMIN_ASSIGNMENT_CODES)[keyof typeof ADMIN_ASSIGNMENT_CODES];

/**
 * "assigned" = vincolata via flusso assegnazioni (riga in floorplan_assignments)
 * "legacy"   = floorplans row creata via richiesta approvata (vecchio flusso), senza assignment
 * "not_assigned" = nessuna piantina
 */
export type AssignmentStatus = "assigned" | "legacy" | "not_assigned";

/** Multi-piantina: una "stanza" di una sede = una piantina (assegnata o legacy). */
export type RoomAssignment = {
  status: "assigned" | "legacy";
  /** Global library layout id (presente solo per status="assigned") */
  layoutId: string | null;
  layoutName: string | null;
  sourceLayoutUpdatedAt: string | null;
  materializedFloorplanId: string | null;
  /** Id del floorplan della stanza (assigned: materializzato; legacy: floorplans.id). Chiave per rimuovere. */
  floorplanId: string | null;
  /**
   * Bridge #1: true se il template globale è stato modificato dopo la materializzazione
   * (`sourceLayoutUpdatedAt !== layout.updatedAt`) → lo snapshot va ri-applicato. Sempre
   * false per "legacy".
   */
  stale: boolean;
};

export type ClubLocationAssignmentRow = {
  id: string;
  name: string;
  /** Multi-piantina: le stanze (piantine) assegnate a questa sede. Vuoto = nessuna. */
  rooms: RoomAssignment[];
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

  const [locations, globalLayouts, assigns, floorplans] = await Promise.all([
    locationsRepo.listByTenantId(club.id),
    globalFloorplanLayoutsRepo.listAll(),
    floorplanAssignmentsRepo.listByTenantId(club.id),
    floorplansRepo.listByTenantId(club.id),
  ]);

  const layoutById = new Map(globalLayouts.map((g) => [g.id, g]));

  const locationRows: ClubLocationAssignmentRow[] = locations.map((loc) => {
    const rooms: RoomAssignment[] = [];
    const materializedIds = new Set<string>();

    // 1) Stanze assegnate: una per assegnazione attiva (multi-piantina).
    for (const a of assigns) {
      if (a.locationId !== loc.id || !a.isActive || !a.layoutId) continue;
      const g = layoutById.get(a.layoutId) ?? null;
      if (!g) continue;
      if (a.materializedFloorplanId) materializedIds.add(a.materializedFloorplanId);
      rooms.push({
        status: "assigned",
        layoutId: a.layoutId,
        layoutName: g.name,
        sourceLayoutUpdatedAt: a.sourceLayoutUpdatedAt ?? null,
        materializedFloorplanId: a.materializedFloorplanId ?? null,
        floorplanId: a.materializedFloorplanId ?? null,
        // Disallineato se il template è cambiato dopo la materializzazione.
        stale: (a.sourceLayoutUpdatedAt ?? null) !== g.updatedAt,
      });
    }

    // 2) Stanze "legacy": floorplan della sede NON materializzati da un'assegnazione
    // attiva (creati via flusso richiesta approvata). Restano visibili e rimovibili.
    for (const fp of floorplans) {
      if (fp.locationId !== loc.id || materializedIds.has(fp.id)) continue;
      rooms.push({
        status: "legacy",
        layoutId: null,
        layoutName: fp.name,
        sourceLayoutUpdatedAt: null,
        materializedFloorplanId: null,
        floorplanId: fp.id,
        stale: false,
      });
    }

    return { id: loc.id, name: loc.name, rooms };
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

  const assignGuard = await openEventOnLocationFailure(club.id, location.id);
  if (assignGuard) return assignGuard;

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
  /** Multi-piantina: id della stanza (floorplan) da rimuovere. Le altre stanze restano. */
  floorplanId: string;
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

  // Nota (Opzione A, 2026-07-05): NIENTE guard "serata aperta" sull'unassign. Togliere la
  // piantina a serata avviata è una capacità voluta e sicura (stacca → list-mode, tavoli/live
  // preservati; vedi reservations.integration Test 4). Il guard resta solo su assign/reassign,
  // dove il pericolo è sostituire la piantina sotto una serata in corso.
  try {
    // Multi-piantina: rimuovi SOLO la stanza (floorplan) indicata; le altre sedi/stanze
    // restano intatte. Ibrido prima (delete tavoli senza prenotazioni, detach con storico),
    // poi rimozione atomica di assegnazione + floorplan + oggetti (gestisce anche i legacy).
    await clearMaterializedOperationalTablesForLocation({
      tenantId: club.id,
      locationId: location.id,
      floorplanId: input.floorplanId,
    });
    await unassignAndRemoveSnapshot({
      tenantId: club.id,
      locationId: location.id,
      floorplanId: input.floorplanId,
    });
  } catch (err) {
    console.error("[admin-floorplan-assignment] unassign failed:", err);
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
