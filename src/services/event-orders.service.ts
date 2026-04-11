import * as eventOrdersRepo from "@/repos/event-orders.repo";
import * as eventsRepo from "@/repos/events.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import type { EventOrderSourceUi } from "@/lib/orders/order-source";
import { ORDER_REQUIRES_OPEN_SERATA_MESSAGE } from "@/lib/orders/order-draft-domain";
import { LIVE_CONTEXT_CODES } from "@/lib/live-context-codes";

export async function createOrGetDraftOrder(input: {
  tenantId: string;
  userId: string;
  eventId: string;
  reservationId: string;
  sourceUi: EventOrderSourceUi;
}): Promise<
  | { ok: true; orderId: string; reused: boolean }
  | { ok: false; code: string; message: string }
> {
  const res = await tableReservationsRepo.getByIdAndTenantId(input.reservationId, input.tenantId);
  if (!res) {
    return { ok: false, code: "RESERVATION_NOT_FOUND", message: "Prenotazione non trovata" };
  }
  if (res.eventId !== input.eventId) {
    return { ok: false, code: "EVENT_MISMATCH", message: "Prenotazione non appartiene a questa serata" };
  }

  const eventRow = await eventsRepo.getById(input.eventId);
  if (!eventRow || eventRow.tenantId !== input.tenantId) {
    return { ok: false, code: LIVE_CONTEXT_CODES.EVENT_NOT_FOUND, message: "Serata non trovata" };
  }
  if (eventRow.status !== "open") {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_NOT_OPEN,
      message: ORDER_REQUIRES_OPEN_SERATA_MESSAGE,
    };
  }

  const existing = await eventOrdersRepo.findBozzaByReservationId(input.reservationId);
  if (existing) {
    return { ok: true, orderId: existing.id, reused: true };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await eventOrdersRepo.insertEventOrder({
    id,
    tenantId: input.tenantId,
    eventId: input.eventId,
    reservationId: input.reservationId,
    createdByUserId: input.userId,
    sourceUi: input.sourceUi,
    createdAt: now,
    updatedAt: now,
  });
  return { ok: true, orderId: id, reused: false };
}

export async function listOrdersForEvent(tenantId: string, eventId: string) {
  return eventOrdersRepo.listByTenantAndEventId(tenantId, eventId);
}
