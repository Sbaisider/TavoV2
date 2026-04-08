/**
 * Live table state service (Step 8). Event-scoped operational status and details
 * for the active event floorplan. Single source of truth: `event_table_live`.
 * Mutations guarded by requireEventOperableForSerata (scheduled + open).
 *
 * Modello v1 — serata: un solo stato live corrente per (evento, tavolo standard o extra).
 * Non supportato: split/merge tavolo, più prenotazioni operative simultanee sullo stesso tavolo.
 *
 * Nome prenotazione/ospite in sala: solo `event_table_live.guest_name` (tabella, mappa, pannello).
 * Non sincronizzare da `table_reservations.guest_name` verso il live (evita doppia fonte operativa).
 */

import type { LiveRow } from "@/lib/live-row";
import { buildPaymentSummaryForLiveFromReservation } from "@/lib/reservation-live-display";
import { getWorkingEventForTenant } from "@/lib/active-event";
import * as liveContext from "@/services/events/live-context.service";
import * as eventsRepo from "@/repos/events.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as eventTableLiveRepo from "@/repos/event-table-live.repo";
import * as eventExtraTablesRepo from "@/repos/event-extra-tables.repo";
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
import type { EventTableLive, TableReservation } from "@/db/schema";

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

/** `tableUiLabel` = etichetta UI (codice venue o nome extra); non usare per matching o update. */
function mapDbRowToLiveRow(row: EventTableLive, tableUiLabel: string): LiveRow {
  const vid = row.venueTableId;
  const eid = row.eventExtraTableId;
  return {
    id: row.id,
    kind: vid ? "venue" : "extra",
    venueTableId: vid,
    eventExtraTableId: eid,
    displayCode: tableUiLabel,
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
        });
      }
    }
  }
  return liveRows.map((lr) => {
    if (lr.kind !== "venue" || !lr.venueTableId) return lr;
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
    };
  });
}

/**
 * Get live table state for an event. If eventId omitted, resolve working event.
 * Read-only: when eventId is provided, any event status is allowed for reading.
 */
export async function getLiveStateForEvent(
  tenantId: string,
  eventId?: string | null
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

  const rawRows = await eventTableLiveRepo.listByEventId(resolvedEventId);
  const extraTables = await eventExtraTablesRepo.listByEventId(resolvedEventId);
  const extraById = new Map(extraTables.map((e) => [e.id, e]));

  const buildExtraLiveRows = (): LiveRow[] => {
    const out: LiveRow[] = [];
    for (const r of rawRows) {
      if (!r.eventExtraTableId) continue;
      const ex = extraById.get(r.eventExtraTableId);
      if (ex && ex.tenantId === tenantId) {
        out.push(mapDbRowToLiveRow(r, ex.name));
      }
    }
    return out;
  };

  if (!eventLocationId) {
    const liveRows = buildExtraLiveRows();
    return {
      ok: true,
      eventId: resolvedEventId,
      liveRows,
      locationAudit: {
        eventLocationId: null,
        includedRowCount: liveRows.length,
        excludedCrossLocationRowCount: rawRows.length - liveRows.length,
      },
    };
  }

  const venueIds = [
    ...new Set(
      rawRows.filter((r) => r.venueTableId != null).map((r) => r.venueTableId as string)
    ),
  ];
  const tableMap = new Map<string, Awaited<ReturnType<typeof venueTablesRepo.getById>>>();
  await Promise.all(
    venueIds.map(async (vid) => {
      const t = await venueTablesRepo.getById(vid);
      if (t && t.tenantId === tenantId) tableMap.set(vid, t);
    })
  );

  const liveRows: LiveRow[] = [];
  let excludedVenue = 0;

  for (const r of rawRows) {
    if (r.venueTableId) {
      const t = tableMap.get(r.venueTableId);
      const tLoc = t?.locationId?.trim() || null;
      const evLoc = eventLocationId?.trim() || null;
      const venueMatches =
        t != null && evLoc != null && (tLoc === null || tLoc === evLoc);
      if (venueMatches) {
        liveRows.push(mapDbRowToLiveRow(r, t.code));
      } else {
        excludedVenue += 1;
      }
    } else if (r.eventExtraTableId) {
      const ex = extraById.get(r.eventExtraTableId);
      if (ex && ex.tenantId === tenantId) {
        liveRows.push(mapDbRowToLiveRow(r, ex.name));
      }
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
  /** Solo tavoli sede: overlay mappa serata (`event_table_live`), non floorplan strutturale. */
  mapCanvasX?: number | null;
  mapCanvasY?: number | null;
  mapCanvasW?: number | null;
  mapCanvasH?: number | null;
  mapCanvasRotation?: number | null;
};

export type UpdateLiveStateResult =
  | { ok: true; row: LiveRow; eventId: string }
  | { ok: false; code: string; message: string };

async function toLiveRowVenue(
  tenantId: string,
  venueTableId: string,
  dbRow: EventTableLive
): Promise<LiveRow> {
  const t = await venueTablesRepo.getByIdAndTenantId(venueTableId, tenantId);
  const code = t?.code ?? venueTableId;
  return mapDbRowToLiveRow(dbRow, code);
}

async function toLiveRowExtra(
  tenantId: string,
  eventExtraTableId: string,
  dbRow: EventTableLive
): Promise<LiveRow> {
  const ex = await eventExtraTablesRepo.getByIdAndTenantId(eventExtraTableId, tenantId);
  const name = ex?.name ?? eventExtraTableId;
  return mapDbRowToLiveRow(dbRow, name);
}

/**
 * Update (or create) live state for one standard venue table in an event.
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
    if (touchesMapGeometry && !touchesCoreState) {
      return {
        ok: false,
        code: "LIVE_ROW_MISSING",
        message:
          "Stato live per questo tavolo non ancora disponibile. Attendi la sincronizzazione con la prenotazione o ricarica la pagina.",
      };
    }
  }

  const applyPayload = (): eventTableLiveRepo.UpdateEventTableLive => {
    const updates: eventTableLiveRepo.UpdateEventTableLive = { updatedAt: now };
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
    await eventTableLiveRepo.update(existing.id, applyPayload());
    const updated = await eventTableLiveRepo.getByEventAndVenueTable(resolvedEventId, venueTableId);
    return {
      ok: true,
      row: await toLiveRowVenue(tenantId, venueTableId, updated!),
      eventId: resolvedEventId,
    };
  }

  const peopleCount =
    payload.peopleCount !== undefined && Number.isFinite(Number(payload.peopleCount)) && Number(payload.peopleCount) >= 0
      ? Math.round(Number(payload.peopleCount))
      : 0;
  const payersCount =
    payload.payersCount !== undefined && Number.isFinite(Number(payload.payersCount)) && Number(payload.payersCount) >= 0
      ? Math.round(Number(payload.payersCount))
      : 0;

  await eventTableLiveRepo.upsertVenueLive({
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
  });

  const row = await eventTableLiveRepo.getByEventAndVenueTable(resolvedEventId, venueTableId);
  return {
    ok: true,
    row: await toLiveRowVenue(tenantId, venueTableId, row!),
    eventId: resolvedEventId,
  };
}

/**
 * Update (or create) live state for one event-only extra table.
 */
export async function updateLiveStateForExtraTable(
  tenantId: string,
  eventId: string | null | undefined,
  eventExtraTableId: string,
  payload: UpdateLiveStatePayload
): Promise<UpdateLiveStateResult> {
  let resolvedEventId: string;

  if (eventId) {
    const required = await liveContext.requireEventOperableForSerata(tenantId, eventId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    resolvedEventId = required.event.id;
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
  }

  const extra = await eventExtraTablesRepo.getByIdAndTenantId(eventExtraTableId, tenantId);
  if (!extra || extra.eventId !== resolvedEventId) {
    return {
      ok: false,
      code: "EVENT_EXTRA_TABLE_NOT_FOUND",
      message: "Tavolo extra non trovato o non appartiene a questa serata",
    };
  }

  const existing = await eventTableLiveRepo.getByEventAndExtraTable(resolvedEventId, eventExtraTableId);
  const now = new Date().toISOString();

  const applyPayload = (): eventTableLiveRepo.UpdateEventTableLive => {
    const updates: eventTableLiveRepo.UpdateEventTableLive = { updatedAt: now };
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
    return updates;
  };

  if (existing) {
    await eventTableLiveRepo.update(existing.id, applyPayload());
    const updated = await eventTableLiveRepo.getByEventAndExtraTable(resolvedEventId, eventExtraTableId);
    return {
      ok: true,
      row: await toLiveRowExtra(tenantId, eventExtraTableId, updated!),
      eventId: resolvedEventId,
    };
  }

  const peopleCount =
    payload.peopleCount !== undefined && Number.isFinite(Number(payload.peopleCount)) && Number(payload.peopleCount) >= 0
      ? Math.round(Number(payload.peopleCount))
      : 0;
  const payersCount =
    payload.payersCount !== undefined && Number.isFinite(Number(payload.payersCount)) && Number(payload.payersCount) >= 0
      ? Math.round(Number(payload.payersCount))
      : 0;

  await eventTableLiveRepo.upsertExtraLive({
    id: crypto.randomUUID(),
    tenantId,
    eventId: resolvedEventId,
    eventExtraTableId,
    liveStatus: payload.liveStatus ?? "FREE",
    peopleCount,
    payersCount,
    paymentSummary: payload.paymentSummary?.trim() || null,
    prName: payload.prName?.trim() || null,
    notes: payload.notes?.trim() || null,
    guestName: payload.guestName?.trim() || null,
    createdAt: now,
    updatedAt: now,
  });

  const row = await eventTableLiveRepo.getByEventAndExtraTable(resolvedEventId, eventExtraTableId);
  return {
    ok: true,
    row: await toLiveRowExtra(tenantId, eventExtraTableId, row!),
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
    /** Imposta `event_table_live.guest_name` (unica fonte operativa). Non leggere da `table_reservations`. */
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
  const vtLoc = venueTable.locationId?.trim() || null;
  if (vtLoc != null && vtLoc !== eventLoc) {
    return false;
  }

  const existing = await eventTableLiveRepo.getByEventAndVenueTable(eventId, venueTableId);
  const now = new Date().toISOString();
  const peopleCount = opts.peopleCount ?? 0;

  if (existing) {
    await eventTableLiveRepo.update(existing.id, {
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
    });
    return true;
  }

  await eventTableLiveRepo.upsertVenueLive({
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
  });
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
  const vtLoc = venueTable.locationId?.trim() || null;
  if (vtLoc != null && vtLoc !== eventLoc) {
    return false;
  }

  const existing = await eventTableLiveRepo.getByEventAndVenueTable(eventId, venueTableId);
  const now = new Date().toISOString();
  const peopleCount = opts.peopleCount ?? 0;

  if (existing) {
    await eventTableLiveRepo.update(existing.id, {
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
    });
    return true;
  }

  await eventTableLiveRepo.upsertVenueLive({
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
  });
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
  await eventTableLiveRepo.update(existing.id, {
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
  });
  return true;
}

export async function reconcileLiveRowForReservation(
  tenantId: string,
  reservation: TableReservation
): Promise<boolean> {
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
