/**
 * Live table state service (Step 8). Event-scoped operational status and details
 * for the active event floorplan. Single source of truth: event_table_live.
 * Step 10: live mutations guarded by requireOpenEvent / requireEventOpen.
 */

import * as liveContext from "@/services/events/live-context.service";
import * as eventsRepo from "@/repos/events.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as eventTableLiveRepo from "@/repos/event-table-live.repo";

export const NO_ACTIVE_EVENT_CODE = liveContext.LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT;

export type LiveTableRow = Awaited<ReturnType<typeof eventTableLiveRepo.listByEventId>>[number];

export type GetLiveStateResult =
  | { ok: true; eventId: string; liveRows: LiveTableRow[] }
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

  if (eventId) {
    const event = await eventsRepo.getById(eventId);
    if (!event || event.tenantId !== tenantId) {
      return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
    }
    resolvedEventId = event.id;
  } else {
    const required = await liveContext.requireOpenEvent(tenantId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    resolvedEventId = required.event.id;
  }

  const liveRows = await eventTableLiveRepo.listByEventId(resolvedEventId);
  return { ok: true, eventId: resolvedEventId, liveRows };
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

  if (eventId) {
    const required = await liveContext.requireEventOpen(tenantId, eventId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    resolvedEventId = required.event.id;
  } else {
    const required = await liveContext.requireOpenEvent(tenantId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    resolvedEventId = required.event.id;
  }

  const venueTable = await venueTablesRepo.getByIdAndTenantId(venueTableId, tenantId);
  if (!venueTable) {
    return {
      ok: false,
      code: "VENUE_TABLE_NOT_FOUND",
      message: "Tavolo non trovato o non appartiene a questo club",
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
 * Ensure a live row exists for (eventId, venueTableId) with RESERVED and optional details.
 * Called when creating a reservation (Step 7) so the map stays in sync.
 */
export async function setReservedFromReservation(
  tenantId: string,
  eventId: string,
  venueTableId: string,
  opts: { prName?: string | null; peopleCount?: number; notes?: string | null }
): Promise<void> {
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
    return;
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
}
