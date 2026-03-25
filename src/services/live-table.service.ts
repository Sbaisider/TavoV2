/**
 * Live table state service (Step 8). Event-scoped operational status and details
 * for the active event floorplan. Single source of truth: event_table_live.
 * Step 10: live mutations guarded by requireOpenEvent / requireEventOpen.
 */

import * as liveContext from "@/services/events/live-context.service";
import * as eventsRepo from "@/repos/events.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as eventTableLiveRepo from "@/repos/event-table-live.repo";
import { VENUE_TABLE_LOCATION_MISMATCH_CODE } from "@/services/club-tables-audit.service";
import {
  reservationParticipatesInOperationalLogic,
  venueTableIdHeldByOperationalReservation,
} from "@/services/reservation-operational-policy";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import { deriveOperationalMatterForReservationRow } from "@/services/reservation-integrity-enrichment.service";
import type { TableReservation } from "@/db/schema";

export const NO_ACTIVE_EVENT_CODE = liveContext.LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT;

export type LiveTableRow = Awaited<ReturnType<typeof eventTableLiveRepo.listByEventId>>[number];

export type LiveStateLocationAudit = {
  eventLocationId: string | null;
  includedRowCount: number;
  excludedCrossLocationRowCount: number;
};

export type GetLiveStateResult =
  | { ok: true; eventId: string; liveRows: LiveTableRow[]; locationAudit: LiveStateLocationAudit }
  | { ok: false; code: string; message: string };

/**
 * Get live table state for an event. If eventId omitted, resolve active open event (guard).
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
    const required = await liveContext.requireOpenEvent(tenantId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    resolvedEventId = required.event.id;
    eventLocationId = (required.event.locationId || "").trim() || null;
  }

  const rawRows = await eventTableLiveRepo.listByEventId(resolvedEventId);
  if (!eventLocationId) {
    return {
      ok: true,
      eventId: resolvedEventId,
      liveRows: [],
      locationAudit: {
        eventLocationId: null,
        includedRowCount: 0,
        excludedCrossLocationRowCount: rawRows.length,
      },
    };
  }

  const venueIds = [...new Set(rawRows.map((r) => r.venueTableId))];
  const tableMap = new Map<string, Awaited<ReturnType<typeof venueTablesRepo.getById>>>();
  await Promise.all(
    venueIds.map(async (vid) => {
      const t = await venueTablesRepo.getById(vid);
      if (t && t.tenantId === tenantId) tableMap.set(vid, t);
    })
  );

  const liveRows = rawRows.filter((r) => {
    const t = tableMap.get(r.venueTableId);
    return t != null && t.locationId === eventLocationId;
  });
  const excludedCrossLocationRowCount = rawRows.length - liveRows.length;

  return {
    ok: true,
    eventId: resolvedEventId,
    liveRows,
    locationAudit: {
      eventLocationId,
      includedRowCount: liveRows.length,
      excludedCrossLocationRowCount,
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
};

export type UpdateLiveStateResult =
  | { ok: true; row: LiveTableRow }
  | { ok: false; code: string; message: string };

/**
 * Update (or create) live state for one table in an event. If eventId omitted, use active event.
 * Step 10: requires event to be open (no mutation when scheduled or closed).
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
    const required = await liveContext.requireEventOpen(tenantId, eventId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    resolvedEventId = required.event.id;
    eventLocationId = required.event.locationId;
  } else {
    const required = await liveContext.requireOpenEvent(tenantId);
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
  if (venueTable.locationId !== eventLocationId) {
    return {
      ok: false,
      code: VENUE_TABLE_LOCATION_MISMATCH_CODE,
      message:
        "Il tavolo non appartiene alla stessa sede dell'evento (venue_table.location_id !== event.location_id).",
    };
  }

  const existing = await eventTableLiveRepo.getByEventAndVenueTable(
    resolvedEventId,
    venueTableId
  );
  const now = new Date().toISOString();

  if (existing) {
    const updates: eventTableLiveRepo.UpdateEventTableLive = {
      updatedAt: now,
    };
    if (payload.liveStatus !== undefined) updates.liveStatus = payload.liveStatus;
    if (payload.peopleCount !== undefined)
      updates.peopleCount = Number.isFinite(Number(payload.peopleCount)) && Number(payload.peopleCount) >= 0
        ? Math.round(Number(payload.peopleCount))
        : 0;
    if (payload.payersCount !== undefined)
      updates.payersCount = Number.isFinite(Number(payload.payersCount)) && Number(payload.payersCount) >= 0
        ? Math.round(Number(payload.payersCount))
        : 0;
    if (payload.paymentSummary !== undefined)
      updates.paymentSummary = payload.paymentSummary?.trim() || null;
    if (payload.prName !== undefined) updates.prName = payload.prName?.trim() || null;
    if (payload.notes !== undefined) updates.notes = payload.notes?.trim() || null;

    await eventTableLiveRepo.update(existing.id, updates);
    const updated = await eventTableLiveRepo.getByEventAndVenueTable(
      resolvedEventId,
      venueTableId
    );
    return { ok: true, row: updated! };
  }

  const id = crypto.randomUUID();
  const peopleCount =
    payload.peopleCount !== undefined && Number.isFinite(Number(payload.peopleCount)) && Number(payload.peopleCount) >= 0
      ? Math.round(Number(payload.peopleCount))
      : 0;
  const payersCount =
    payload.payersCount !== undefined && Number.isFinite(Number(payload.payersCount)) && Number(payload.payersCount) >= 0
      ? Math.round(Number(payload.payersCount))
      : 0;

  await eventTableLiveRepo.upsert({
    id,
    tenantId,
    eventId: resolvedEventId,
    venueTableId,
    liveStatus: payload.liveStatus ?? "FREE",
    peopleCount,
    payersCount,
    paymentSummary: payload.paymentSummary?.trim() || null,
    prName: payload.prName?.trim() || null,
    notes: payload.notes?.trim() || null,
    createdAt: now,
    updatedAt: now,
  });

  const row = await eventTableLiveRepo.getByEventAndVenueTable(
    resolvedEventId,
    venueTableId
  );
  return { ok: true, row: row! };
}

/**
 * Ensure a live row exists for the given reservation with RESERVED and optional details.
 * Called when creating a reservation (Step 7) so the map stays in sync.
 * Returns false if event/table locations do not match (defense in depth; caller should rollback reservation).
 *
 * operationalMatter must always be derived, never provided as input: `deriveOperationalMatterForReservationRow`
 * → `enrichSingleReservationForTenant` (same path as list). Only `ACTIVE` may write live state.
 * Step 6.7: never branch on `row.status` or integrity here for operativity — only on derived matter.
 */
export async function setReservedFromReservation(
  tenantId: string,
  reservationId: string,
  opts: {
    prName?: string | null;
    peopleCount?: number;
    notes?: string | null;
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
  if (
    !event ||
    event.tenantId !== tenantId ||
    !venueTable ||
    !eventLoc ||
    venueTable.locationId !== eventLoc
  ) {
    return false;
  }

  const existing = await eventTableLiveRepo.getByEventAndVenueTable(eventId, venueTableId);
  const now = new Date().toISOString();
  const peopleCount = opts.peopleCount ?? 0;

  if (existing) {
    await eventTableLiveRepo.update(existing.id, {
      liveStatus: "RESERVED",
      peopleCount,
      prName: opts.prName?.trim() || existing.prName,
      notes: opts.notes?.trim() ?? existing.notes,
      updatedAt: now,
    });
    return true;
  }

  await eventTableLiveRepo.upsert({
    id: crypto.randomUUID(),
    tenantId,
    eventId,
    venueTableId,
    liveStatus: "RESERVED",
    peopleCount,
    payersCount: 0,
    paymentSummary: null,
    prName: opts.prName?.trim() || null,
    notes: opts.notes?.trim() || null,
    createdAt: now,
    updatedAt: now,
  });
  return true;
}

/**
 * Step 8: live row reflects guests seated (`liveStatus` ACTIVE). Same integrity/location guards as
 * `setReservedFromReservation`; only operational ACTIVE rows may write live.
 */
export async function setActiveFromReservation(
  tenantId: string,
  reservationId: string,
  opts: {
    prName?: string | null;
    peopleCount?: number;
    notes?: string | null;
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
  if (
    !event ||
    event.tenantId !== tenantId ||
    !venueTable ||
    !eventLoc ||
    venueTable.locationId !== eventLoc
  ) {
    return false;
  }

  const existing = await eventTableLiveRepo.getByEventAndVenueTable(eventId, venueTableId);
  const now = new Date().toISOString();
  const peopleCount = opts.peopleCount ?? 0;

  if (existing) {
    await eventTableLiveRepo.update(existing.id, {
      liveStatus: "ACTIVE",
      peopleCount,
      prName: opts.prName?.trim() || existing.prName,
      notes: opts.notes?.trim() ?? existing.notes,
      updatedAt: now,
    });
    return true;
  }

  await eventTableLiveRepo.upsert({
    id: crypto.randomUUID(),
    tenantId,
    eventId,
    venueTableId,
    liveStatus: "ACTIVE",
    peopleCount,
    payersCount: 0,
    paymentSummary: null,
    prName: opts.prName?.trim() || null,
    notes: opts.notes?.trim() || null,
    createdAt: now,
    updatedAt: now,
  });
  return true;
}

/**
 * Step 8: release map occupancy for (event, venue table). Idempotent if row missing or other tenant.
 */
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
    updatedAt: now,
  });
  return true;
}

/**
 * Step 8: drive `event_table_live` from canonical operational truth after a reservation status change.
 * Non-holding / non-operational rows clear to FREE; no live writes for HISTORICAL matter beyond clearing.
 */
export async function reconcileLiveRowForReservation(
  tenantId: string,
  reservation: TableReservation
): Promise<boolean> {
  const matter = await deriveOperationalMatterForReservationRow(tenantId, reservation);
  const holds = venueTableIdHeldByOperationalReservation(matter, reservation.status);
  if (!holds) {
    return clearLiveHoldForVenueTable(tenantId, reservation.eventId, reservation.venueTableId);
  }
  if (reservation.status === "SEATED") {
    return setActiveFromReservation(tenantId, reservation.id, {
      peopleCount: reservation.pax,
      notes: reservation.notes,
    });
  }
  if (reservation.status === "RESERVED") {
    return setReservedFromReservation(tenantId, reservation.id, {
      peopleCount: reservation.pax,
      notes: reservation.notes,
    });
  }
  return clearLiveHoldForVenueTable(tenantId, reservation.eventId, reservation.venueTableId);
}
