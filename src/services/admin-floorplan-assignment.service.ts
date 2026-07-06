import * as tenantsRepo from "@/repos/tenants.repo";
import * as locationsRepo from "@/repos/locations.repo";
import * as globalFloorplanLayoutsRepo from "@/repos/global-floorplan-layouts.repo";
import * as floorplanAssignmentsRepo from "@/repos/floorplan-assignments.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import { sqliteDb } from "@/db";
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

export type ClubLocationAssignmentRow = {
  id: string;
  name: string;
  assignment: {
    status: AssignmentStatus;
    /** Global library layout id (presente solo per status="assigned") */
    layoutId: string | null;
    layoutName: string | null;
    sourceLayoutUpdatedAt: string | null;
    materializedFloorplanId: string | null;
    /** Id del floorplan visibile lato club (presente per "assigned" e "legacy") */
    floorplanId: string | null;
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

  const [locations, globalLayouts, assigns, floorplans] = await Promise.all([
    locationsRepo.listByTenantId(club.id),
    globalFloorplanLayoutsRepo.listAll(),
    floorplanAssignmentsRepo.listByTenantId(club.id),
    floorplansRepo.listByTenantId(club.id),
  ]);

  const layoutById = new Map(globalLayouts.map((g) => [g.id, g]));
  // Mappa locationId → floorplan (per riconoscere piantine "legacy" create via
  // approvazione richiesta che non hanno una riga in floorplan_assignments).
  // NON filtro `isActive`: una unassign precedente può aver settato is_active=0
  // sulla floorplans row senza cancellarla, ma il listing lato club non filtra
  // is_active, quindi resta visibile. L'admin deve poterla rimuovere comunque.
  const floorplanByLocation = new Map<string, (typeof floorplans)[number]>();
  for (const fp of floorplans) {
    if (!floorplanByLocation.has(fp.locationId)) {
      floorplanByLocation.set(fp.locationId, fp);
    }
  }

  const locationRows: ClubLocationAssignmentRow[] = locations.map((loc) => {
    const row = assigns.find((a) => a.locationId === loc.id) ?? null;
    const g =
      row?.isActive && row.layoutId ? (layoutById.get(row.layoutId) ?? null) : null;

    if (g) {
      return {
        id: loc.id,
        name: loc.name,
        assignment: {
          status: "assigned",
          layoutId: row?.isActive && row.layoutId ? row.layoutId : null,
          layoutName: g.name,
          sourceLayoutUpdatedAt: row?.sourceLayoutUpdatedAt ?? null,
          materializedFloorplanId: row?.materializedFloorplanId ?? null,
          floorplanId: row?.materializedFloorplanId ?? null,
        },
      };
    }

    // Nessuna assignment attiva: controlla se esiste un floorplan "legacy"
    // (creato via flusso richiesta approvata). Lato club è comunque visibile.
    const legacy = floorplanByLocation.get(loc.id);
    if (legacy) {
      return {
        id: loc.id,
        name: loc.name,
        assignment: {
          status: "legacy",
          layoutId: null,
          layoutName: legacy.name,
          sourceLayoutUpdatedAt: null,
          materializedFloorplanId: null,
          floorplanId: legacy.id,
        },
      };
    }

    return {
      id: loc.id,
      name: loc.name,
      assignment: {
        status: "not_assigned",
        layoutId: null,
        layoutName: null,
        sourceLayoutUpdatedAt: null,
        materializedFloorplanId: null,
        floorplanId: null,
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
    // Bridge #2 (ibrido): prima pulisci i tavoli materializzati — delete quelli senza
    // prenotazioni, detach quelli con storico. Va PRIMA di rimuovere floorplan/oggetti,
    // così le survivor hanno già floorplan_object_id = NULL (nessuna FK violata al DELETE).
    await clearMaterializedOperationalTablesForLocation({
      tenantId: club.id,
      locationId: location.id,
    });
    await unassignAndRemoveSnapshot({ tenantId: club.id, locationId: location.id });
    // Cleanup aggiuntivo: floorplans "legacy" (creati via flusso richiesta approvata)
    // non hanno una riga di assignment, quindi unassignAndRemoveSnapshot non li
    // tocca. Cancello qui esplicitamente i floorplan attivi rimasti per la sede,
    // insieme ai loro floorplan_objects e ai riferimenti in venue_tables. Tutto
    // dentro una transazione sincrona per atomicità.
    const now = new Date().toISOString();
    const cleanup = sqliteDb.transaction(() => {
      const legacyRows = sqliteDb
        .prepare(
          `SELECT id FROM floorplans
           WHERE tenant_id = ? AND location_id = ?`
        )
        .all(club.id, location.id) as Array<{ id: string }>;
      for (const fp of legacyRows) {
        // 1) Sgancia venue_tables che referenziano il floorplan o i suoi oggetti.
        sqliteDb
          .prepare(
            `UPDATE venue_tables
             SET floorplan_id = NULL, floorplan_object_id = NULL, updated_at = ?
             WHERE tenant_id = ? AND location_id = ? AND floorplan_id = ?`
          )
          .run(now, club.id, location.id, fp.id);
        // 2) Sgancia floorplan_requests.created_floorplan_id (FK verso floorplans.id).
        //    Necessario o il DELETE seguente fallisce con FOREIGN KEY constraint.
        //    Le richieste restano (con lo storico), perdono solo il riferimento.
        sqliteDb
          .prepare(
            `UPDATE floorplan_requests
             SET created_floorplan_id = NULL
             WHERE created_floorplan_id = ?`
          )
          .run(fp.id);
        // 3) Cancella oggetti + floorplan.
        sqliteDb.prepare(`DELETE FROM floorplan_objects WHERE floorplan_id = ?`).run(fp.id);
        sqliteDb.prepare(`DELETE FROM floorplans WHERE id = ?`).run(fp.id);
      }
    });
    cleanup();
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
