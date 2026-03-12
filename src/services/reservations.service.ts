/**
 * Table reservations service. Event-aware: live operations use active event;
 * historical/detail operations use explicit eventId (validated tenant ownership).
 * Step 10: create/list for active context guarded by requireOpenEvent.
 */

import * as liveContext from "@/services/events/live-context.service";
import * as eventsRepo from "@/repos/events.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import * as liveTableService from "@/services/live-table.service";

export const NO_ACTIVE_EVENT_CODE = liveContext.LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT;

export type ListReservationsResult =
  | { ok: true; eventId: string; reservations: Awaited<ReturnType<typeof tableReservationsRepo.listByEventId>> }
  | { ok: false; code: string; message: string };

/**
 * List reservations for a tenant (read-only). Does not require an open event.
 * - If eventId is provided: load that event, enforce tenant scope, allow read for scheduled/open/closed.
 * - If eventId is omitted: resolve preferred readable event (open > latest scheduled > latest closed); if none, return empty list.
 */
export async function listReservations(
  tenantId: string,
  eventId?: string | null
): Promise<ListReservationsResult> {
  if (eventId) {
    const event = await eventsRepo.getById(eventId);
    if (!event) {
      return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
    }
    if (event.tenantId !== tenantId) {
      return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
    }
    const reservations = await tableReservationsRepo.listByEventId(eventId);
    return { ok: true, eventId: event.id, reservations };
  }

  const preferred = await eventsRepo.findPreferredReadableEventByTenantId(tenantId);
  if (!preferred) {
    return { ok: true, eventId: "", reservations: [] };
  }
  const reservations = await tableReservationsRepo.listByEventId(preferred.id);
  return { ok: true, eventId: preferred.id, reservations };
}

export type CreateReservationPayload = {
  venueTableId: string;
  guestName?: string | null;
  pax?: number | null;
  notes?: string | null;
  eventId?: string | null;
};

export type CreateReservationResult =
  | { ok: true; reservation: Awaited<ReturnType<typeof tableReservationsRepo.getById>> }
  | { ok: false; code: string; message: string };

/**
 * Create a reservation. If eventId is provided, require that event to be open.
 * If eventId is absent, require active open event. Validate venueTable belongs to tenant.
 * Step 10: no mutation when event is scheduled or closed.
 */
export async function createReservation(
  tenantId: string,
  payload: CreateReservationPayload
): Promise<CreateReservationResult> {
  let eventId: string;

  if (payload.eventId) {
    const required = await liveContext.requireEventOpen(tenantId, payload.eventId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    eventId = required.event.id;
  } else {
    const required = await liveContext.requireOpenEvent(tenantId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    eventId = required.event.id;
  }

  const venueTable = await venueTablesRepo.getByIdAndTenantId(
    payload.venueTableId,
    tenantId
  );
  if (!venueTable) {
    return {
      ok: false,
      code: "VENUE_TABLE_NOT_FOUND",
      message: "Tavolo non trovato o non appartiene a questo club",
    };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const pax = Number.isFinite(Number(payload.pax)) && Number(payload.pax) >= 0
    ? Math.round(Number(payload.pax))
    : 0;

  await tableReservationsRepo.create({
    id,
    tenantId,
    eventId,
    venueTableId: payload.venueTableId,
    guestName: payload.guestName?.trim() || null,
    pax,
    status: "RESERVED",
    notes: payload.notes?.trim() || null,
    createdAt: now,
    updatedAt: now,
  });

  await liveTableService.setReservedFromReservation(tenantId, eventId, payload.venueTableId, {
    peopleCount: pax,
    notes: payload.notes?.trim() || null,
  });

  const reservation = await tableReservationsRepo.getById(id);
  return { ok: true, reservation };
}
