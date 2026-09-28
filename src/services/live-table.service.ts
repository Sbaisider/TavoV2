import "server-only";
/**
 * Live table state service (Step 8). Event-scoped operational status and details
 * for the active event floorplan. Single source of truth: `event_table_live`.
 * Mutations guarded by requireEventOperableForSerata (scheduled + open).
 *
 * Modello: un solo stato live per (evento, venue_table_id). Tavoli creati in serata
 * sono `venue_tables` con `table_kind = live_event`.
 *
 * Nome prenotazione/ospite in sala: solo `event_table_live.guest_name` (tabella, mappa, pannello).
 *
 * --- Enforcement scritture `event_table_live` (Task 1 / 4) ---
 * Unica orchestrazione mutazioni: questo file + `event-table-live-writes.internal.ts` + purge SQL qui.
 * Repo pubblico read-only. Dettaglio enforcement, lint, test: `docs/event-table-live-exceptions-policy.md` §K; remediation batch legacy §L.
 */

import type { LiveRow } from "@/lib/live-row";
import {
  LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED_CODE,
  LIVE_TABLE_STALE_WRITE_CODE,
} from "@/lib/optimistic-write-codes";
import { buildPaymentSummaryForLiveFromReservation } from "@/lib/reservation-live-display";
import { getWorkingEventForTenant } from "@/lib/active-event";
import { isLocationInScope, type ActorLocationScope } from "@/lib/location-scope";
import * as liveContext from "@/services/events/live-context.service";
import * as eventsRepo from "@/repos/events.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as eventTableLiveRepo from "@/repos/event-table-live.repo";
import * as eventTableLiveWrites from "@/repos/event-table-live-writes.internal";
import type { UpdateEventTableLive } from "@/repos/event-table-live-writes.internal";
import { sqliteDb } from "@/db";
import { VENUE_TABLE_LOCATION_MISMATCH_CODE } from "@/services/club-tables-audit.service";
import {
  reservationParticipatesInOperationalLogic,
  venueTableIdHeldByOperationalReservation,
} from "@/services/reservation-operational-policy";
import {
  deriveOperationalMatterForReservationRow,
  enrichReservationsForEvent,
} from "@/services/reservation-integrity-enrichment.service";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import type { EventTableLive, TableReservation, VenueTable } from "@/db/schema";

export const NO_ACTIVE_EVENT_CODE = liveContext.LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT;

export type LiveTableRow = EventTableLive;

export type LiveStateLocationAudit = {
  eventLocationId: string | null;
  includedRowCount: number;
  excludedCrossLocationRowCount: number;
};

export type GetLiveStateResult =
  | { ok: true; eventId: string; liveRows: LiveRow[]; locationAudit: LiveStateLocationAudit }
  | { ok: false; code: string; message: string };

function mapDbRowToLiveRow(
  row: EventTableLive,
  vt: Pick<VenueTable, "code" | "name" | "tableKind" | "createdForEventId">
): LiveRow {
  const displayCode =
    vt.tableKind === "live_event" ? (vt.name?.trim() || vt.code) : vt.code;
  return {
    id: row.id,
    venueTableId: row.venueTableId,
    tableKind: vt.tableKind,
    createdForEventId: vt.createdForEventId ?? null,
    displayCode,
    liveStatus: row.liveStatus,
    peopleCount: row.peopleCount,
    payersCount: row.payersCount,
    paymentSummary: row.paymentSummary ?? null,
    prName: row.prName ?? null,
    notes: row.notes ?? null,
    guestName: row.guestName ?? null,
    mapCanvasX: row.mapCanvasX ?? null,
    mapCanvasY: row.mapCanvasY ?? null,
    mapCanvasW: row.mapCanvasW ?? null,
    mapCanvasH: row.mapCanvasH ?? null,
    mapCanvasRotation: row.mapCanvasRotation ?? 0,
    updatedAt: row.updatedAt,
  };
}

async function attachReservationMetaToVenueLiveRows(
  tenantId: string,
  event: NonNullable<Awaited<ReturnType<typeof eventsRepo.getById>>>,
  liveRows: LiveRow[]
): Promise<LiveRow[]> {
  const raw = await tableReservationsRepo.listByEventId(event.id);
  const { reservations } = await enrichReservationsForEvent(tenantId, event, raw);
  const byVenue = new Map<
    string,
    {
      id: string;
      zone: string | null;
      reservationStatus: TableReservation["status"];
      paxPaymentJson: string | null;
      paxPricesJson: string | null;
      paxPaidJson: string | null;
      reservationUpdatedAt: string;
    }
  >();
  for (const r of reservations) {
    if (venueTableIdHeldByOperationalReservation(r.operationalMatter, r.status)) {
      if (!byVenue.has(r.venueTableId)) {
        byVenue.set(r.venueTableId, {
          id: r.id,
          zone: r.zone ?? null,
          reservationStatus: r.status,
          paxPaymentJson: r.paxPaymentJson ?? null,
          paxPricesJson: r.paxPricesJson ?? null,
          paxPaidJson: r.paxPaidJson ?? null,
          reservationUpdatedAt: r.updatedAt,
        });
      }
    }
  }
  return liveRows.map((lr) => {
    if (!lr.venueTableId) return lr;
    const meta = byVenue.get(lr.venueTableId);
    if (!meta) {
      return {
        ...lr,
        reservationId: null,
        zone: null,
        reservationStatus: null,
        paxPaymentJson: null,
        paxPricesJson: null,
        paxPaidJson: null,
        reservationUpdatedAt: null,
      };
    }
    return {
      ...lr,
      reservationId: meta.id,
      zone: meta.zone,
      reservationStatus: meta.reservationStatus,
      paxPaymentJson: meta.paxPaymentJson,
      paxPricesJson: meta.paxPricesJson,
      paxPaidJson: meta.paxPaidJson,
      reservationUpdatedAt: meta.reservationUpdatedAt,
    };
  });
}

/**
 * Get live table state for an event. If eventId omitted, resolve working event.
 * Read-only: when eventId is provided, any event status is allowed for reading.
 */
export async function getLiveStateForEvent(
  tenantId: string,
  eventId?: string | null,
  actorScope?: ActorLocationScope
): Promise<GetLiveStateResult> {
  let resolvedEventId: string;

  let eventLocationId: string | null = null;
  if (eventId) {
    const event = await eventsRepo.getById(eventId);
    if (!event || event.tenantId !== tenantId) {
      return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
    }
    resolvedEventId = event.id;
    eventLocationId = (event.locationId || "").trim() || null;
  } else {
    const ev = await getWorkingEventForTenant(tenantId);
    if (!ev) {
      return {
        ok: false,
        code: liveContext.LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT,
        message:
          "Nessuna serata aperta o programmata per questo club. Crea o programma una serata da Serate.",
      };
    }
    resolvedEventId = ev.id;
    eventLocationId = (ev.locationId || "").trim() || null;
  }

  // SC2 (D3): a LIMITED member out of the event's location scope sees an empty live floor.
  if (actorScope && !isLocationInScope(actorScope, eventLocationId)) {
    return {
      ok: true,
      eventId: "",
      liveRows: [],
      locationAudit: { eventLocationId: null, includedRowCount: 0, excludedCrossLocationRowCount: 0 },
    };
  }

  const rawRows = await eventTableLiveRepo.listByEventId(resolvedEventId);

  const venueIds = [...new Set(rawRows.map((r) => r.venueTableId))];
  const tableMap = new Map<string, VenueTable>();
  await Promise.all(
    venueIds.map(async (vid) => {
      const t = await venueTablesRepo.getById(vid);
      if (t && t.tenantId === tenantId) tableMap.set(vid, t);
    })
  );

  const liveRows: LiveRow[] = [];
  let excludedVenue = 0;

  if (!eventLocationId) {
    for (const r of rawRows) {
      const t = tableMap.get(r.venueTableId);
      if (!t) {
        excludedVenue += 1;
        continue;
      }
      liveRows.push(mapDbRowToLiveRow(r, t));
    }
    const eventForEnrich = await eventsRepo.getById(resolvedEventId);
    let outRows = liveRows;
    if (eventForEnrich && eventForEnrich.tenantId === tenantId) {
      outRows = await attachReservationMetaToVenueLiveRows(tenantId, eventForEnrich, liveRows);
    }
    return {
      ok: true,
      eventId: resolvedEventId,
      liveRows: outRows,
      locationAudit: {
        eventLocationId: null,
        includedRowCount: outRows.length,
        excludedCrossLocationRowCount: excludedVenue,
      },
    };
  }

  const evLoc = eventLocationId;
  for (const r of rawRows) {
    const t = tableMap.get(r.venueTableId);
    if (!t) {
      excludedVenue += 1;
      continue;
    }

    const isLiveEventForThisSerata =
      t.tableKind === "live_event" && t.createdForEventId === resolvedEventId;

    if (isLiveEventForThisSerata) {
      liveRows.push(mapDbRowToLiveRow(r, t));
      continue;
    }

    const tLoc = t.locationId?.trim() || null;
    const venueMatches = evLoc != null && (tLoc === null || tLoc === evLoc);
    if (venueMatches) {
      liveRows.push(mapDbRowToLiveRow(r, t));
    } else {
      excludedVenue += 1;
    }
  }

  const eventForEnrich = await eventsRepo.getById(resolvedEventId);
  let outRows = liveRows;
  if (eventForEnrich && eventForEnrich.tenantId === tenantId) {
    outRows = await attachReservationMetaToVenueLiveRows(tenantId, eventForEnrich, liveRows);
  }

  return {
    ok: true,
    eventId: resolvedEventId,
    liveRows: outRows,
    locationAudit: {
      eventLocationId,
      includedRowCount: outRows.length,
      excludedCrossLocationRowCount: excludedVenue,
    },
  };
}

export type UpdateLiveStatePayload = {
  liveStatus?: "FREE" | "RESERVED" | "ACTIVE";
  peopleCount?: number | null;
  payersCount?: number | null;
  paymentSummary?: string | null;
  prName?: string | null;
  notes?: string | null;
  guestName?: string | null;
  /** Overlay mappa serata (`event_table_live`), non floorplan strutturale. */
  mapCanvasX?: number | null;
  mapCanvasY?: number | null;
  mapCanvasW?: number | null;
  mapCanvasH?: number | null;
  mapCanvasRotation?: number | null;
  /**
   * Obbligatorio quando esiste già una riga `event_table_live` per (evento, tavolo).
   * Deve coincidere con `event_table_live.updated_at` letto dal client (Task 5.4).
   */
  expectedUpdatedAt?: string | null;
};

export type UpdateLiveStateResult =
  | { ok: true; row: LiveRow; eventId: string; /** Task 5.5: nessun campo mutabile è cambiato. */ noOp?: boolean }
  | { ok: false; code: string; message: string; currentUpdatedAt?: string };

export type CreateLiveEventVenueTableInput = {
  name: string;
  capacity?: number;
  zone?: string | null;
};

/** Codice log strutturato Task 4B.1 — `venue_tables` live_event senza `event_table_live`. */
const LIVE_EVENT_ORPHAN_LOG_CODE = "LIVE_EVENT_VENUE_WITHOUT_LIVE_ROW" as const;

function logLiveEventOrphanStructured(payload: {
  tenantId: string;
  eventId: string;
  orphanVenueTableIds: string[];
  context: string;
  note?: string;
}): void {
  console.error(
    JSON.stringify({
      level: "ERROR",
      code: LIVE_EVENT_ORPHAN_LOG_CODE,
      tenantId: payload.tenantId,
      eventId: payload.eventId,
      orphanVenueTableIds: payload.orphanVenueTableIds,
      context: payload.context,
      note:
        payload.note ??
        "TODO(4B.2): solo osservabilità; nessun insert live né delete venue automatici al di fuori dei flussi canonici.",
      timestamp: new Date().toISOString(),
    })
  );
}

/**
 * Rileva `venue_tables` con `table_kind = live_event` per la serata senza riga corrispondente in `event_table_live`.
 * Nessuna mutazione DB.
 */
export async function detectOrphanLiveEventTables(
  tenantId: string,
  eventId: string
): Promise<VenueTable[]> {
  const liveVenues = await venueTablesRepo.listLiveEventByCreatedForEventId(tenantId, eventId);
  const orphans: VenueTable[] = [];
  for (const v of liveVenues) {
    const live = await eventTableLiveRepo.getByEventAndVenueTable(eventId, v.id);
    if (!live) orphans.push(v);
  }
  return orphans;
}

export type LegacyOrphanLiveRemediationReport = {
  scanned: number;
  eligible: number;
  repaired: number;
  skipped: number;
};

const LIVE_EVENT_LEGACY_ORPHAN_REPAIRED_CODE = "LIVE_EVENT_LEGACY_ORPHAN_REPAIRED" as const;
const LIVE_EVENT_LEGACY_ORPHAN_SKIPPED_CODE = "LIVE_EVENT_LEGACY_ORPHAN_SKIPPED" as const;
const LIVE_EVENT_LEGACY_REMEDIATION_COMPLETED_CODE = "LIVE_EVENT_LEGACY_REMEDIATION_COMPLETED" as const;
const LEGACY_ORPHAN_REMEDIATION_CONTEXT = "remediateLegacyOrphanLiveEventTables" as const;

type LegacyEligibilityFail = { ok: false; reason: string; eventId: string | null };
type LegacyEligibilityOk = { ok: true; eventId: string };

async function evaluateLegacyOrphanEligibilityForRepair(
  tenantId: string,
  vt: VenueTable
): Promise<LegacyEligibilityFail | LegacyEligibilityOk> {
  if (vt.tableKind !== "live_event") {
    return { ok: false, reason: "NOT_LIVE_EVENT", eventId: vt.createdForEventId ?? null };
  }
  const eventId = (vt.createdForEventId ?? "").trim();
  if (!eventId) {
    return { ok: false, reason: "MISSING_CREATED_FOR_EVENT_ID", eventId: null };
  }
  const liveRow = await eventTableLiveRepo.getByEventAndVenueTable(eventId, vt.id);
  if (liveRow) {
    return { ok: false, reason: "LIVE_ROW_ALREADY_EXISTS", eventId };
  }
  const event = await eventsRepo.getById(eventId);
  if (!event) {
    return { ok: false, reason: "EVENT_NOT_FOUND", eventId };
  }
  if (event.tenantId !== tenantId) {
    return { ok: false, reason: "EVENT_TENANT_MISMATCH", eventId };
  }
  const evLoc = (event.locationId ?? "").trim();
  if (!evLoc) {
    return { ok: false, reason: "EVENT_LOCATION_EMPTY", eventId };
  }
  const vtLoc = (vt.locationId ?? "").trim();
  if (vtLoc !== evLoc) {
    return { ok: false, reason: "LOCATION_MISMATCH", eventId };
  }
  return { ok: true, eventId };
}

/** Stessi default di `createLiveEventVenueTable` → `eventTableLiveWrites.createVenueRow` (Task 3). */
async function createMinimalLiveRowForLiveEventVenueTable(
  tenantId: string,
  eventId: string,
  venueTableId: string
): Promise<void> {
  const now = new Date().toISOString();
  await eventTableLiveWrites.createVenueRow({
    id: crypto.randomUUID(),
    tenantId,
    eventId,
    venueTableId,
    liveStatus: "FREE",
    peopleCount: 0,
    payersCount: 0,
    paymentSummary: null,
    prName: null,
    notes: null,
    guestName: null,
    mapCanvasX: null,
    mapCanvasY: null,
    mapCanvasW: null,
    mapCanvasH: null,
    mapCanvasRotation: 0,
    createdAt: now,
    updatedAt: now,
  });
}

async function collectLegacyOrphanLiveEventVenues(
  tenantId: string,
  scopeEventId: string | undefined
): Promise<VenueTable[]> {
  if (scopeEventId != null && scopeEventId.trim() !== "") {
    return detectOrphanLiveEventTables(tenantId, scopeEventId.trim());
  }
  const all = await venueTablesRepo.listLiveEventVenuesWithCreatedForEventByTenant(tenantId);
  const orphans: VenueTable[] = [];
  for (const vt of all) {
    const cid = (vt.createdForEventId ?? "").trim();
    if (!cid) continue;
    const live = await eventTableLiveRepo.getByEventAndVenueTable(cid, vt.id);
    if (!live) orphans.push(vt);
  }
  return orphans;
}

/**
 * Remediation batch esplicita (non runtime): crea `event_table_live` per `venue_tables` live_event legacy
 * senza riga live, solo se rigidi criteri di eligibility (vedi `docs/event-table-live-exceptions-policy.md` §L).
 * Idempotente. `eventId` opzionale: se assente, perimetro = tutti gli orphan del tenant.
 */
export async function remediateLegacyOrphanLiveEventTables(
  tenantId: string,
  eventId?: string | null
): Promise<LegacyOrphanLiveRemediationReport> {
  const orphans = await collectLegacyOrphanLiveEventVenues(tenantId, eventId ?? undefined);
  orphans.sort((a, b) => a.id.localeCompare(b.id));

  let scanned = 0;
  let eligible = 0;
  let repaired = 0;
  let skipped = 0;

  for (const vt of orphans) {
    scanned++;
    const ev = await evaluateLegacyOrphanEligibilityForRepair(tenantId, vt);
    if (!ev.ok) {
      skipped++;
      console.warn(
        JSON.stringify({
          level: "WARN",
          code: LIVE_EVENT_LEGACY_ORPHAN_SKIPPED_CODE,
          tenantId,
          eventId: ev.eventId,
          venueTableId: vt.id,
          reason: ev.reason,
          context: LEGACY_ORPHAN_REMEDIATION_CONTEXT,
          timestamp: new Date().toISOString(),
        })
      );
      continue;
    }
    const eid = ev.eventId;
    const recheck = await eventTableLiveRepo.getByEventAndVenueTable(eid, vt.id);
    if (recheck) {
      skipped++;
      console.warn(
        JSON.stringify({
          level: "WARN",
          code: LIVE_EVENT_LEGACY_ORPHAN_SKIPPED_CODE,
          tenantId,
          eventId: eid,
          venueTableId: vt.id,
          reason: "LIVE_ROW_ALREADY_EXISTS",
          context: LEGACY_ORPHAN_REMEDIATION_CONTEXT,
          timestamp: new Date().toISOString(),
        })
      );
      continue;
    }
    eligible++;
    try {
      await createMinimalLiveRowForLiveEventVenueTable(tenantId, eid, vt.id);
      repaired++;
      console.info(
        JSON.stringify({
          level: "INFO",
          code: LIVE_EVENT_LEGACY_ORPHAN_REPAIRED_CODE,
          tenantId,
          eventId: eid,
          venueTableId: vt.id,
          context: LEGACY_ORPHAN_REMEDIATION_CONTEXT,
          timestamp: new Date().toISOString(),
        })
      );
    } catch {
      skipped++;
      console.warn(
        JSON.stringify({
          level: "WARN",
          code: LIVE_EVENT_LEGACY_ORPHAN_SKIPPED_CODE,
          tenantId,
          eventId: eid,
          venueTableId: vt.id,
          reason: "INSERT_FAILED",
          context: LEGACY_ORPHAN_REMEDIATION_CONTEXT,
          timestamp: new Date().toISOString(),
        })
      );
    }
  }

  const scopedEventId = eventId != null && eventId.trim() !== "" ? eventId.trim() : null;
  console.info(
    JSON.stringify({
      level: "INFO",
      code: LIVE_EVENT_LEGACY_REMEDIATION_COMPLETED_CODE,
      tenantId,
      eventId: scopedEventId,
      scanned,
      eligible,
      repaired,
      skipped,
      context: LEGACY_ORPHAN_REMEDIATION_CONTEXT,
      timestamp: new Date().toISOString(),
    })
  );

  return { scanned, eligible, repaired, skipped };
}

async function logOrphanLiveEventTablesIfAny(
  tenantId: string,
  eventId: string,
  context: string,
  note?: string
): Promise<void> {
  const orphans = await detectOrphanLiveEventTables(tenantId, eventId);
  if (orphans.length === 0) return;
  logLiveEventOrphanStructured({
    tenantId,
    eventId,
    orphanVenueTableIds: orphans.map((o) => o.id),
    context,
    note,
  });
}

async function allocateUniqueLiveEventCode(
  tenantId: string,
  locationId: string
): Promise<string> {
  for (let i = 0; i < 32; i++) {
    const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
    const code = `L${suffix}`;
    const clash = await venueTablesRepo.findByTenantIdLocationIdAndCode(tenantId, locationId, code);
    if (!clash) return code;
  }
  return `L${crypto.randomUUID().replace(/-/g, "")}`;
}

/**
 * Crea un tavolo canonico `venue_tables` (`live_event`) per la serata e la riga `event_table_live`
 * accoppiata (stesso boundary, writer interno). Default live: tavolo libero in sala, non posizionato in mappa.
 *
 * Indivisibilità logica vs DB: il successo richiede entrambe le righe; **non** è una singola transazione SQL.
 * Si usa **compensazione applicativa** (insert venue → insert live; se live fallisce → `removeById` venue).
 * Se anche il rollback venue fallisce → `LIVE_ROW_BOOTSTRAP_FAILED` (stato anomalo, richiede repair operativo; vedi
 * `docs/event-table-live-exceptions-policy.md` §H).
 */
export async function createLiveEventVenueTable(
  tenantId: string,
  eventId: string,
  input: CreateLiveEventVenueTableInput
): Promise<
  | { ok: true; venueTable: VenueTable }
  | { ok: false; code: string; message: string }
> {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Il nome è obbligatorio" };
  }

  const gate = await liveContext.requireEventOperableForSerata(tenantId, eventId);
  if (!gate.ok) {
    return { ok: false, code: gate.code, message: gate.message };
  }

  const event = gate.event;
  const locationId = (event.locationId || "").trim();
  if (!locationId) {
    return {
      ok: false,
      code: "EVENT_LOCATION_REQUIRED",
      message: "La serata deve avere una sede per creare tavoli live",
    };
  }

  const existing = await venueTablesRepo.listLiveEventByCreatedForEventId(tenantId, eventId);
  const maxSort = existing.reduce((m, r) => Math.max(m, r.sortOrder), -1);
  const cap =
    input.capacity !== undefined && Number.isFinite(input.capacity) && input.capacity >= 0
      ? Math.round(input.capacity)
      : 4;

  const now = new Date().toISOString();
  const venueTableId = crypto.randomUUID();
  const liveRowId = crypto.randomUUID();
  const code = await allocateUniqueLiveEventCode(tenantId, locationId);

  await venueTablesRepo.create({
    id: venueTableId,
    tenantId,
    locationId,
    floorplanId: null,
    floorplanObjectId: null,
    code,
    name,
    capacity: cap,
    zone: input.zone?.trim() || null,
    sortOrder: maxSort + 1,
    isActive: true,
    tableKind: "live_event",
    createdForEventId: eventId,
    createdAt: now,
    updatedAt: now,
  });

  try {
    await eventTableLiveWrites.createVenueRow({
      id: liveRowId,
      tenantId,
      eventId,
      venueTableId,
      liveStatus: "FREE",
      peopleCount: 0,
      payersCount: 0,
      paymentSummary: null,
      prName: null,
      notes: null,
      guestName: null,
      mapCanvasX: null,
      mapCanvasY: null,
      mapCanvasW: null,
      mapCanvasH: null,
      mapCanvasRotation: 0,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    try {
      await venueTablesRepo.removeById(venueTableId);
      await logOrphanLiveEventTablesIfAny(
        tenantId,
        eventId,
        "createLiveEventVenueTable.LIVE_ROW_BOOTSTRAP_FAILED_after_venue_compensated",
        "Bootstrap live fallito; venue compensato (rimosso). Log eventuali altri orfani sulla stessa serata."
      );
    } catch (rollbackErr) {
      // Compensazione incompleta: non è uno stato accettabile; solo esplicito + log per repair.
      console.error(
        "[createLiveEventVenueTable] live row bootstrap failed and venue rollback failed:",
        err,
        rollbackErr
      );
      await logOrphanLiveEventTablesIfAny(
        tenantId,
        eventId,
        "createLiveEventVenueTable.LIVE_ROW_BOOTSTRAP_FAILED_venue_stuck",
        "Bootstrap live fallito e rollback venue fallito — venue live_event senza riga live (policy §H)."
      );
      return {
        ok: false,
        code: "LIVE_ROW_BOOTSTRAP_FAILED",
        message:
          "Impossibile creare lo stato live per il tavolo; ripristino parziale. Contatta il supporto se persiste.",
      };
    }
    console.error("[createLiveEventVenueTable] live row bootstrap failed, venue compensated (removed):", err);
    return {
      ok: false,
      code: "LIVE_ROW_BOOTSTRAP_FAILED",
      message: "Impossibile creare lo stato live per il tavolo. Riprova.",
    };
  }

  const venueTable = await venueTablesRepo.getById(venueTableId);
  if (!venueTable) {
    return { ok: false, code: "CREATE_FAILED", message: "Creazione non riuscita" };
  }
  return { ok: true, venueTable };
}

async function toLiveRowVenue(tenantId: string, venueTableId: string, dbRow: EventTableLive): Promise<LiveRow> {
  const t = await venueTablesRepo.getByIdAndTenantId(venueTableId, tenantId);
  if (!t) {
    return mapDbRowToLiveRow(dbRow, {
      code: venueTableId,
      name: null,
      tableKind: "structural",
      createdForEventId: null,
    });
  }
  return mapDbRowToLiveRow(dbRow, t);
}

/**
 * Update (or create) live state for one venue table in an event.
 */
export async function updateLiveState(
  tenantId: string,
  eventId: string | null | undefined,
  venueTableId: string,
  payload: UpdateLiveStatePayload
): Promise<UpdateLiveStateResult> {
  let resolvedEventId: string;
  let eventLocationId: string;

  if (eventId) {
    const required = await liveContext.requireEventOperableForSerata(tenantId, eventId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    resolvedEventId = required.event.id;
    eventLocationId = required.event.locationId;
  } else {
    const ev = await getWorkingEventForTenant(tenantId);
    if (!ev) {
      return {
        ok: false,
        code: liveContext.LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT,
        message:
          "Nessuna serata aperta o programmata per questo club. Crea o programma una serata da Serate.",
      };
    }
    const required = await liveContext.requireEventOperableForSerata(tenantId, ev.id);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    resolvedEventId = required.event.id;
    eventLocationId = required.event.locationId;
  }

  const venueTable = await venueTablesRepo.getByIdAndTenantId(venueTableId, tenantId);
  if (!venueTable) {
    return {
      ok: false,
      code: "VENUE_TABLE_NOT_FOUND",
      message: "Tavolo non trovato o non appartiene a questo club",
    };
  }

  const isLiveEventForThisSerata =
    venueTable.tableKind === "live_event" && venueTable.createdForEventId === resolvedEventId;

  if (!isLiveEventForThisSerata) {
    const evLoc = (eventLocationId || "").trim() || null;
    const vtLoc = venueTable.locationId?.trim() || null;
    if (vtLoc != null && evLoc != null && vtLoc !== evLoc) {
      return {
        ok: false,
        code: VENUE_TABLE_LOCATION_MISMATCH_CODE,
        message:
          "Il tavolo non appartiene alla stessa sede dell'evento (venue_table.location_id !== event.location_id).",
      };
    }
    if (vtLoc != null && !evLoc) {
      return {
        ok: false,
        code: VENUE_TABLE_LOCATION_MISMATCH_CODE,
        message: "L'evento non ha una sede ma il tavolo è legato a una sede.",
      };
    }
  } else if (venueTable.createdForEventId !== resolvedEventId) {
    return {
      ok: false,
      code: "VENUE_TABLE_EVENT_MISMATCH",
      message: "Il tavolo live non appartiene a questa serata",
    };
  }

  const existing = await eventTableLiveRepo.getByEventAndVenueTable(resolvedEventId, venueTableId);
  const now = new Date().toISOString();

  if (!existing) {
    const touchesMapGeometry =
      payload.mapCanvasX !== undefined ||
      payload.mapCanvasY !== undefined ||
      payload.mapCanvasW !== undefined ||
      payload.mapCanvasH !== undefined ||
      payload.mapCanvasRotation !== undefined;
    const touchesCoreState =
      payload.liveStatus !== undefined ||
      payload.peopleCount !== undefined ||
      payload.payersCount !== undefined ||
      payload.paymentSummary !== undefined ||
      payload.prName !== undefined ||
      payload.notes !== undefined ||
      payload.guestName !== undefined;
    // LIVE_ROW_MISSING: tipico tavolo sede senza riga finché non c’è reconcile; può anche indicare legacy
    // pre-Task-3 (§I policy). Non sanare implicitamente da UI — remediation esplicita o percorsi canonici.
    if (touchesMapGeometry && !touchesCoreState && !isLiveEventForThisSerata) {
      return {
        ok: false,
        code: "LIVE_ROW_MISSING",
        message:
          "Stato live per questo tavolo non ancora disponibile. Attendi la sincronizzazione con la prenotazione o ricarica la pagina.",
      };
    }
  }

  const applyPayload = (): UpdateEventTableLive => {
    const updates: UpdateEventTableLive = { updatedAt: now };
    if (payload.liveStatus !== undefined) updates.liveStatus = payload.liveStatus;
    if (payload.peopleCount !== undefined)
      updates.peopleCount =
        Number.isFinite(Number(payload.peopleCount)) && Number(payload.peopleCount) >= 0
          ? Math.round(Number(payload.peopleCount))
          : 0;
    if (payload.payersCount !== undefined)
      updates.payersCount =
        Number.isFinite(Number(payload.payersCount)) && Number(payload.payersCount) >= 0
          ? Math.round(Number(payload.payersCount))
          : 0;
    if (payload.paymentSummary !== undefined)
      updates.paymentSummary = payload.paymentSummary?.trim() || null;
    if (payload.prName !== undefined) updates.prName = payload.prName?.trim() || null;
    if (payload.notes !== undefined) updates.notes = payload.notes?.trim() || null;
    if (payload.guestName !== undefined) updates.guestName = payload.guestName?.trim() || null;
    if (payload.mapCanvasX !== undefined) updates.mapCanvasX = payload.mapCanvasX;
    if (payload.mapCanvasY !== undefined) updates.mapCanvasY = payload.mapCanvasY;
    if (payload.mapCanvasW !== undefined) updates.mapCanvasW = payload.mapCanvasW;
    if (payload.mapCanvasH !== undefined) updates.mapCanvasH = payload.mapCanvasH;
    if (payload.mapCanvasRotation !== undefined) updates.mapCanvasRotation = payload.mapCanvasRotation;
    return updates;
  };

  if (existing) {
    const exp = payload.expectedUpdatedAt?.trim() ?? "";
    if (!exp) {
      return {
        ok: false,
        code: LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED_CODE,
        message:
          "expectedUpdatedAt è obbligatorio quando esiste già uno stato live per questo tavolo. Ricarica la serata.",
      };
    }
    const data = applyPayload();
    const patchResult = await eventTableLiveWrites.updateIfExpectedUpdatedAt(existing.id, exp, data);
    if (patchResult.outcome === "stale") {
      const fresh = await eventTableLiveRepo.getByEventAndVenueTable(resolvedEventId, venueTableId);
      return {
        ok: false,
        code: LIVE_TABLE_STALE_WRITE_CODE,
        message: "Stato live modificato altrove. Ricarica e riprova.",
        currentUpdatedAt: fresh?.updatedAt ?? "",
      };
    }
    const updated = await eventTableLiveRepo.getByEventAndVenueTable(resolvedEventId, venueTableId);
    if (!updated) {
      return {
        ok: false,
        code: "INTERNAL",
        message: "Riga live non recuperata dopo l’aggiornamento.",
      };
    }
    return {
      ok: true,
      row: await toLiveRowVenue(tenantId, venueTableId, updated),
      eventId: resolvedEventId,
      ...(patchResult.outcome === "no_op" ? { noOp: true } : {}),
    };
  }

  if (isLiveEventForThisSerata) {
    logLiveEventOrphanStructured({
      tenantId,
      eventId: resolvedEventId,
      orphanVenueTableIds: [venueTableId],
      context: "updateLiveState.before_implicit_upsert",
      note:
        "Tavolo live_event senza riga live: il flusso esistente esegue upsert (nessuna nuova automazione 4B.1).",
    });
  }

  const peopleCount =
    payload.peopleCount !== undefined && Number.isFinite(Number(payload.peopleCount)) && Number(payload.peopleCount) >= 0
      ? Math.round(Number(payload.peopleCount))
      : 0;
  const payersCount =
    payload.payersCount !== undefined && Number.isFinite(Number(payload.payersCount)) && Number(payload.payersCount) >= 0
      ? Math.round(Number(payload.payersCount))
      : 0;

  await eventTableLiveWrites.upsertVenueLive(
    {
      id: crypto.randomUUID(),
      tenantId,
      eventId: resolvedEventId,
      venueTableId,
      liveStatus: payload.liveStatus ?? "FREE",
      peopleCount,
      payersCount,
      paymentSummary: payload.paymentSummary?.trim() || null,
      prName: payload.prName?.trim() || null,
      notes: payload.notes?.trim() || null,
      guestName: payload.guestName?.trim() || null,
      mapCanvasX: payload.mapCanvasX ?? null,
      mapCanvasY: payload.mapCanvasY ?? null,
      mapCanvasW: payload.mapCanvasW ?? null,
      mapCanvasH: payload.mapCanvasH ?? null,
      mapCanvasRotation: payload.mapCanvasRotation ?? 0,
      createdAt: now,
      updatedAt: now,
    },
    { reconcileCause: "updateLiveState_implicit_upsert" }
  );

  const row = await eventTableLiveRepo.getByEventAndVenueTable(resolvedEventId, venueTableId);
  return {
    ok: true,
    row: await toLiveRowVenue(tenantId, venueTableId, row!),
    eventId: resolvedEventId,
  };
}

export async function setReservedFromReservation(
  tenantId: string,
  reservationId: string,
  opts: {
    prName?: string | null;
    peopleCount?: number;
    notes?: string | null;
    guestName?: string | null;
    paymentSummary?: string | null;
  }
): Promise<boolean> {
  const row = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!row) {
    return false;
  }

  const operationalMatter = await deriveOperationalMatterForReservationRow(tenantId, row);
  if (!reservationParticipatesInOperationalLogic(operationalMatter)) {
    return false;
  }

  const eventId = row.eventId;
  const venueTableId = row.venueTableId;

  const event = await eventsRepo.getById(eventId);
  const venueTable = await venueTablesRepo.getByIdAndTenantId(venueTableId, tenantId);
  const eventLoc = (event?.locationId || "").trim();
  if (!event || event.tenantId !== tenantId || !venueTable || !eventLoc) {
    return false;
  }

  const isLiveEventForSerata =
    venueTable.tableKind === "live_event" && venueTable.createdForEventId === eventId;

  if (!isLiveEventForSerata) {
    const vtLoc = venueTable.locationId?.trim() || null;
    if (vtLoc != null && vtLoc !== eventLoc) {
      return false;
    }
  }

  const existing = await eventTableLiveRepo.getByEventAndVenueTable(eventId, venueTableId);
  const now = new Date().toISOString();
  const peopleCount = opts.peopleCount ?? 0;

  if (existing) {
    await eventTableLiveWrites.update(
      existing.id,
      {
        liveStatus: "RESERVED",
        peopleCount,
        prName:
          opts.prName !== undefined ? opts.prName?.trim() || null : existing.prName ?? null,
        notes: opts.notes !== undefined ? opts.notes?.trim() || null : existing.notes ?? null,
        paymentSummary:
          opts.paymentSummary !== undefined
            ? opts.paymentSummary?.trim() || null
            : existing.paymentSummary ?? null,
        ...(opts.guestName !== undefined
          ? { guestName: opts.guestName?.trim() || null }
          : {}),
        updatedAt: now,
      },
      { reconcileCause: "set_reserved_from_reservation" }
    );
    return true;
  }

  await eventTableLiveWrites.upsertVenueLive(
    {
      id: crypto.randomUUID(),
      tenantId,
      eventId,
      venueTableId,
      liveStatus: "RESERVED",
      peopleCount,
      payersCount: 0,
      paymentSummary: opts.paymentSummary?.trim() || null,
      prName: opts.prName?.trim() || null,
      notes: opts.notes?.trim() || null,
      guestName: opts.guestName !== undefined ? opts.guestName?.trim() || null : null,
      createdAt: now,
      updatedAt: now,
    },
    { reconcileCause: "set_reserved_from_reservation_upsert" }
  );
  return true;
}

export async function setActiveFromReservation(
  tenantId: string,
  reservationId: string,
  opts: {
    prName?: string | null;
    peopleCount?: number;
    notes?: string | null;
    guestName?: string | null;
    paymentSummary?: string | null;
  }
): Promise<boolean> {
  const row = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!row) {
    return false;
  }

  const operationalMatter = await deriveOperationalMatterForReservationRow(tenantId, row);
  if (!reservationParticipatesInOperationalLogic(operationalMatter)) {
    return false;
  }

  const eventId = row.eventId;
  const venueTableId = row.venueTableId;

  const event = await eventsRepo.getById(eventId);
  const venueTable = await venueTablesRepo.getByIdAndTenantId(venueTableId, tenantId);
  const eventLoc = (event?.locationId || "").trim();
  if (!event || event.tenantId !== tenantId || !venueTable || !eventLoc) {
    return false;
  }

  const isLiveEventForSerata =
    venueTable.tableKind === "live_event" && venueTable.createdForEventId === eventId;

  if (!isLiveEventForSerata) {
    const vtLoc = venueTable.locationId?.trim() || null;
    if (vtLoc != null && vtLoc !== eventLoc) {
      return false;
    }
  }

  const existing = await eventTableLiveRepo.getByEventAndVenueTable(eventId, venueTableId);
  const now = new Date().toISOString();
  const peopleCount = opts.peopleCount ?? 0;

  if (existing) {
    await eventTableLiveWrites.update(
      existing.id,
      {
        liveStatus: "ACTIVE",
        peopleCount,
        prName:
          opts.prName !== undefined ? opts.prName?.trim() || null : existing.prName ?? null,
        notes: opts.notes !== undefined ? opts.notes?.trim() || null : existing.notes ?? null,
        paymentSummary:
          opts.paymentSummary !== undefined
            ? opts.paymentSummary?.trim() || null
            : existing.paymentSummary ?? null,
        ...(opts.guestName !== undefined
          ? { guestName: opts.guestName?.trim() || null }
          : {}),
        updatedAt: now,
      },
      { reconcileCause: "set_active_from_reservation" }
    );
    return true;
  }

  await eventTableLiveWrites.upsertVenueLive(
    {
      id: crypto.randomUUID(),
      tenantId,
      eventId,
      venueTableId,
      liveStatus: "ACTIVE",
      peopleCount,
      payersCount: 0,
      paymentSummary: opts.paymentSummary?.trim() || null,
      prName: opts.prName?.trim() || null,
      notes: opts.notes?.trim() || null,
      guestName: opts.guestName !== undefined ? opts.guestName?.trim() || null : null,
      createdAt: now,
      updatedAt: now,
    },
    { reconcileCause: "set_active_from_reservation_upsert" }
  );
  return true;
}

export async function clearLiveHoldForVenueTable(
  tenantId: string,
  eventId: string,
  venueTableId: string
): Promise<boolean> {
  const existing = await eventTableLiveRepo.getByEventAndVenueTable(eventId, venueTableId);
  if (!existing || existing.tenantId !== tenantId) {
    return true;
  }
  const now = new Date().toISOString();
  await eventTableLiveWrites.update(
    existing.id,
    {
      liveStatus: "FREE",
      peopleCount: 0,
      payersCount: 0,
      paymentSummary: null,
      prName: null,
      notes: null,
      guestName: null,
      mapCanvasX: null,
      mapCanvasY: null,
      mapCanvasW: null,
      mapCanvasH: null,
      mapCanvasRotation: 0,
      updatedAt: now,
    },
    { reconcileCause: "clear_live_hold_for_venue_table" }
  );
  return true;
}

export async function reconcileLiveRowForReservation(
  tenantId: string,
  reservation: TableReservation
): Promise<boolean> {
  await logOrphanLiveEventTablesIfAny(
    tenantId,
    reservation.eventId,
    "reconcileLiveRowForReservation",
    "Prima di riconciliare la prenotazione: eventuali orfani live_event sulla serata (solo log)."
  );
  const matter = await deriveOperationalMatterForReservationRow(tenantId, reservation);
  const holds = venueTableIdHeldByOperationalReservation(matter, reservation.status);
  if (!holds) {
    return clearLiveHoldForVenueTable(tenantId, reservation.eventId, reservation.venueTableId);
  }
  const paymentSummary = buildPaymentSummaryForLiveFromReservation(
    reservation.pax,
    reservation.paxPaymentJson,
    reservation.paxPricesJson
  );

  if (reservation.status === "SEATED") {
    return setActiveFromReservation(tenantId, reservation.id, {
      peopleCount: reservation.pax,
      notes: reservation.notes,
      prName: reservation.prName,
      guestName: reservation.guestName,
      paymentSummary,
    });
  }
  if (reservation.status === "RESERVED") {
    return setReservedFromReservation(tenantId, reservation.id, {
      peopleCount: reservation.pax,
      notes: reservation.notes,
      guestName: reservation.guestName,
      prName: reservation.prName,
      paymentSummary,
    });
  }
  return clearLiveHoldForVenueTable(tenantId, reservation.eventId, reservation.venueTableId);
}

/**
 * [ALLOWED_EXCEPTION · lifecycle] `docs/event-table-live-exceptions-policy.md`
 * Consentito: DELETE di tutte le righe live per `(tenant_id, venue_table_id)` prima di drop `venue_tables`.
 * Limiti: solo quel tavolo; ingresso atteso `DELETE /api/tables/:id` (dopo controlli prenotazioni sulla route).
 */
export async function deleteAllLiveRowsForVenueTable(tenantId: string, venueTableId: string): Promise<void> {
  await eventTableLiveWrites.deleteAllByVenueTableForTenant(tenantId, venueTableId);
}

/**
 * [ALLOWED_EXCEPTION · lifecycle / materializzazione] `docs/event-table-live-exceptions-policy.md`
 * Consentito: DELETE live per ogni id elencato prima di rimuovere `venue_tables` materializzati.
 * Limiti: solo tenant + id passati; chiamato da `clearMaterializedOperationalTablesForLocation` (hook Step 3, vedi policy).
 */
export async function deleteLiveRowsForTenantAndVenueTableIds(
  tenantId: string,
  venueTableIds: readonly string[]
): Promise<void> {
  for (const id of venueTableIds) {
    await eventTableLiveWrites.deleteAllByVenueTableForTenant(tenantId, id);
  }
}

export type PurgeStaleEventTableLiveResult = {
  /** Rows removed: venue_table_id not found in venue_tables (e.g. after materialized tables deleted on unassign). */
  deletedOrphanVenueReferences: number;
  /** Rows removed: table exists but event.location_id missing or !== table.location_id. */
  deletedLocationDrift: number;
};

const LIVE_EVENT_PURGE_EXECUTED_CODE = "LIVE_EVENT_PURGE_EXECUTED" as const;
const LIVE_EVENT_PURGE_INCONSISTENT_CODE = "LIVE_EVENT_PURGE_INCONSISTENT_RESULT" as const;
const PURGE_STALE_LIVE_CONTEXT = "purgeStaleEventTableLiveRowsForTenant" as const;

type PurgeCandidateSqlRow = { id: string; event_id: string; venue_table_id: string };

function listOrphanPurgeCandidateRowsForTenant(tenantId: string): PurgeCandidateSqlRow[] {
  return sqliteDb
    .prepare(
      `SELECT id, event_id, venue_table_id
       FROM event_table_live
       WHERE tenant_id = ?
         AND venue_table_id IS NOT NULL
         AND venue_table_id NOT IN (SELECT id FROM venue_tables)`
    )
    .all(tenantId) as PurgeCandidateSqlRow[];
}

function listDriftPurgeCandidateRowsForTenant(tenantId: string): PurgeCandidateSqlRow[] {
  return sqliteDb
    .prepare(
      `SELECT etl.id, etl.event_id, etl.venue_table_id
       FROM event_table_live etl
       WHERE etl.tenant_id = ?
         AND EXISTS (
           SELECT 1
           FROM events e
           INNER JOIN venue_tables vt ON vt.id = etl.venue_table_id
           WHERE e.id = etl.event_id
             AND (
               TRIM(COALESCE(e.location_id, '')) = ''
               OR vt.location_id != e.location_id
             )
         )`
    )
    .all(tenantId) as PurgeCandidateSqlRow[];
}

/** Venue_table_id ancora “stale” per (tenant, event) dopo purge — stessi predicati DELETE orfano + drift. */
function listStaleLiveVenueTableIdsForEvent(tenantId: string, eventId: string): string[] {
  const rows = sqliteDb
    .prepare(
      `SELECT DISTINCT etl.venue_table_id AS venue_table_id
       FROM event_table_live etl
       WHERE etl.tenant_id = ? AND etl.event_id = ?
         AND (
           (etl.venue_table_id IS NOT NULL AND etl.venue_table_id NOT IN (SELECT id FROM venue_tables))
           OR EXISTS (
             SELECT 1
             FROM events e
             INNER JOIN venue_tables vt ON vt.id = etl.venue_table_id
             WHERE e.id = etl.event_id
               AND (
                 TRIM(COALESCE(e.location_id, '')) = ''
                 OR vt.location_id != e.location_id
               )
           )
         )`
    )
    .all(tenantId, eventId) as Array<{ venue_table_id: string | null }>;
  return [...new Set(rows.map((r) => r.venue_table_id).filter((v): v is string => v != null && v !== ""))].sort(
    (a, b) => a.localeCompare(b)
  );
}

function groupPurgeCandidatesByEventId(rows: PurgeCandidateSqlRow[]): Map<string, { rowIds: Set<string>; venueIds: Set<string> }> {
  const map = new Map<string, { rowIds: Set<string>; venueIds: Set<string> }>();
  for (const r of rows) {
    let g = map.get(r.event_id);
    if (!g) {
      g = { rowIds: new Set(), venueIds: new Set() };
      map.set(r.event_id, g);
    }
    g.rowIds.add(r.id);
    g.venueIds.add(r.venue_table_id);
  }
  return map;
}

/**
 * [ALLOWED_EXCEPTION · purge / recovery] `docs/event-table-live-exceptions-policy.md` (Step 5B)
 * Consentito: unico SQL DML raw su `event_table_live` — DELETE orfani + drift `location_id`, idempotente.
 * Limiti: per `tenant_id`; non sostituisce `requireEventOperableForSerata`; tipico dopo sync admin piantina.
 *
 * Osservabilità: per ogni `event_id` con almeno una riga candidata al purge, `console.info` JSON (`LIVE_EVENT_PURGE_EXECUTED`);
 * se dopo i DELETE restano righe che matchano ancora i predicati stale, `console.error` (`LIVE_EVENT_PURGE_INCONSISTENT_RESULT`).
 * Nessun cambio ai predicati DELETE rispetto alla versione precedente.
 */
export async function purgeStaleEventTableLiveRowsForTenant(
  tenantId: string
): Promise<PurgeStaleEventTableLiveResult> {
  const orphanCandidates = listOrphanPurgeCandidateRowsForTenant(tenantId);
  const driftCandidates = listDriftPurgeCandidateRowsForTenant(tenantId);
  const mergedRows = [...orphanCandidates, ...driftCandidates];
  const byEvent = groupPurgeCandidatesByEventId(mergedRows);
  const sortedEventIds = [...byEvent.keys()].sort((a, b) => a.localeCompare(b));

  const orphansBeforeByEvent = new Map<string, string[]>();
  for (const eventId of sortedEventIds) {
    const ids = (await detectOrphanLiveEventTables(tenantId, eventId)).map((v) => v.id);
    ids.sort((a, b) => a.localeCompare(b));
    orphansBeforeByEvent.set(eventId, ids);
  }

  const orphanResult = sqliteDb
    .prepare(
      `DELETE FROM event_table_live
       WHERE tenant_id = ?
         AND venue_table_id IS NOT NULL
         AND venue_table_id NOT IN (SELECT id FROM venue_tables)`
    )
    .run(tenantId);

  const driftResult = sqliteDb
    .prepare(
      `DELETE FROM event_table_live
       WHERE tenant_id = ?
         AND EXISTS (
           SELECT 1
           FROM events e
           INNER JOIN venue_tables vt ON vt.id = event_table_live.venue_table_id
           WHERE e.id = event_table_live.event_id
             AND (
               TRIM(COALESCE(e.location_id, '')) = ''
               OR vt.location_id != e.location_id
             )
         )`
    )
    .run(tenantId);

  for (const eventId of sortedEventIds) {
    const g = byEvent.get(eventId)!;
    const beforeCount = g.rowIds.size;
    const deletedCount = beforeCount;
    const purgeVenueTableIds = [...g.venueIds].sort((a, b) => a.localeCompare(b));
    const afterRows = await eventTableLiveRepo.listByEventId(eventId);
    const afterLiveRowCount = afterRows.length;
    const orphanVenueTableIdsAfter = (await detectOrphanLiveEventTables(tenantId, eventId)).map((v) => v.id);
    orphanVenueTableIdsAfter.sort((a, b) => a.localeCompare(b));

    console.info(
      JSON.stringify({
        level: "INFO",
        code: LIVE_EVENT_PURGE_EXECUTED_CODE,
        tenantId,
        eventId,
        beforeCount,
        deletedCount,
        afterLiveRowCount,
        purgeVenueTableIds,
        orphanVenueTableIdsBefore: orphansBeforeByEvent.get(eventId) ?? [],
        orphanVenueTableIdsAfter,
        context: PURGE_STALE_LIVE_CONTEXT,
        timestamp: new Date().toISOString(),
      })
    );

    const remainingVenueTableIds = listStaleLiveVenueTableIdsForEvent(tenantId, eventId);
    if (remainingVenueTableIds.length > 0) {
      console.error(
        JSON.stringify({
          level: "ERROR",
          code: LIVE_EVENT_PURGE_INCONSISTENT_CODE,
          tenantId,
          eventId,
          remainingStaleCount: remainingVenueTableIds.length,
          remainingVenueTableIds,
          note: "POST_PURGE_STALE_PREDICATES_STILL_MATCH",
          context: PURGE_STALE_LIVE_CONTEXT,
          timestamp: new Date().toISOString(),
        })
      );
    }
  }

  return {
    deletedOrphanVenueReferences: orphanResult.changes,
    deletedLocationDrift: driftResult.changes,
  };
}
