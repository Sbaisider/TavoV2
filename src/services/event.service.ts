import { randomUUID } from "crypto";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import * as eventsRepo from "@/repos/events.repo";
import * as eventOrdersRepo from "@/repos/event-orders.repo";
import * as formatsRepo from "@/repos/formats.repo";
import type { InsertEvent } from "@/repos/events.repo";
import { EVENT_RULES, dayKeyRome } from "@/lib/events/rules";

export type CreateEventPayload = {
  tenantId: string;
  locationId: string;
  name: string;
  dateStart: string;
  dateEnd: string;
  visibility: "PUBLIC" | "UNLISTED" | "PRIVATE";
  currency: string;
  formatId?: string | null;
};

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  draft: ["scheduled", "cancelled"],
  scheduled: ["open", "cancelled"],
  open: ["closed"],
  closed: [],
  cancelled: [],
};

export const ERROR_CODES = {
  EVENT_NOT_FOUND: "EVENT_NOT_FOUND",
  INVALID_TRANSITION: "INVALID_TRANSITION",
  OPEN_EVENT_CONFLICT: "OPEN_EVENT_CONFLICT",
  DELETE_NOT_ALLOWED: "DELETE_NOT_ALLOWED",
  /** Regola Tavò discoteche: una sola serata per club per giorno (vedi rules.ts). */
  EVENT_DAY_TAKEN: "EVENT_DAY_TAKEN",
} as const;

export type TransitionError = {
  ok: false;
  code: (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
  error: string;
  details?: unknown;
};

export type TransitionSuccess = { ok: true };

/**
 * Create a new event (Serata). Default status is scheduled so it can be opened immediately.
 * Opening an event is done only via transition API to preserve one-open-per-tenant.
 * When formatId is provided, validates that the format exists and belongs to the same tenant (service-level tenant safety).
 */
export async function createEvent(
  payload: CreateEventPayload,
  actorUserId: string
): Promise<{ ok: true; event: { id: string } & InsertEvent } | { ok: false; error: string; code?: string }> {
  if (payload.formatId) {
    const format = await formatsRepo.getById(payload.formatId);
    if (!format) {
      return { ok: false, error: "Format non trovato" };
    }
    if (format.tenantId !== payload.tenantId) {
      return { ok: false, error: "Format non appartiene a questo club" };
    }
  }

  // Regola Tavò discoteche: una sola serata per club per giorno (config in lib/events/rules.ts).
  // Per allargare la regola in futuro (aperitivo+serata, multi-day) cambiare quel flag.
  if (EVENT_RULES.oneEventPerDayPerTenant) {
    const newDay = dayKeyRome(payload.dateStart);
    if (newDay) {
      const tenantEvents = await eventsRepo.listByTenantId(payload.tenantId);
      const conflict = tenantEvents.find(
        (e) =>
          (e.status === "scheduled" || e.status === "open") && dayKeyRome(e.dateStart) === newDay
      );
      if (conflict) {
        const dayLabel = new Date(payload.dateStart).toLocaleDateString("it-IT", {
          day: "2-digit",
          month: "long",
          year: "numeric",
          timeZone: "Europe/Rome",
        });
        return {
          ok: false,
          code: ERROR_CODES.EVENT_DAY_TAKEN,
          error: `Esiste già una serata per ${dayLabel}: "${conflict.name}". Non puoi crearne un'altra lo stesso giorno.`,
        };
      }
    }
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const data: InsertEvent = {
    id,
    tenantId: payload.tenantId,
    locationId: payload.locationId,
    name: payload.name,
    dateStart: payload.dateStart,
    dateEnd: payload.dateEnd,
    status: "scheduled",
    visibility: payload.visibility,
    currency: payload.currency,
    createdAt: now,
    formatId: payload.formatId ?? null,
  };
  await eventsRepo.create(data);
  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId: payload.tenantId,
    actorUserId,
    action: "event.created",
    entityType: "event",
    entityId: id,
    metaJson: JSON.stringify({ name: payload.name }),
    createdAt: now,
  });
  return { ok: true, event: { ...data, formatId: data.formatId ?? null } as { id: string } & InsertEvent };
}

const DELETABLE_STATUSES = ["draft", "scheduled"] as const;

export type DeleteEventSuccess = { ok: true };
export type DeleteEventError = {
  ok: false;
  code: (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
  error: string;
};

/**
 * Delete an event. Allowed only when status is draft or scheduled.
 */
export async function deleteEvent(
  eventId: string,
  _actorUserId: string
): Promise<DeleteEventSuccess | DeleteEventError> {
  const event = await eventsRepo.findById(eventId);
  if (!event) {
    return { ok: false, code: ERROR_CODES.EVENT_NOT_FOUND, error: "Event not found" };
  }
  if (!DELETABLE_STATUSES.includes(event.status as (typeof DELETABLE_STATUSES)[number])) {
    return {
      ok: false,
      code: ERROR_CODES.DELETE_NOT_ALLOWED,
      error: "Solo le serate in bozza o programmate possono essere eliminate",
    };
  }
  await eventsRepo.deleteById(eventId);
  const now = new Date().toISOString();
  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId: event.tenantId,
    actorUserId: _actorUserId,
    action: "event.deleted",
    entityType: "event",
    entityId: eventId,
    metaJson: JSON.stringify({}),
    createdAt: now,
  });
  return { ok: true };
}

/**
 * Transition event status. Enforces allowed transitions and one-open-per-tenant.
 */
export async function transitionEventStatus(
  eventId: string,
  newStatus: string,
  _actorUserId: string
): Promise<TransitionSuccess | TransitionError> {
  const event = await eventsRepo.findById(eventId);
  if (!event) {
    return { ok: false, code: ERROR_CODES.EVENT_NOT_FOUND, error: "Event not found" };
  }
  const allowed = ALLOWED_TRANSITIONS[event.status];
  if (!allowed?.includes(newStatus)) {
    return {
      ok: false,
      code: ERROR_CODES.INVALID_TRANSITION,
      error: `Transition from ${event.status} to ${newStatus} is not allowed`,
      details: { allowed },
    };
  }
  if (newStatus === "open") {
    const otherOpen = await eventsRepo.findOneOpenEventIdExcluding(event.tenantId, eventId);
    if (otherOpen) {
      return {
        ok: false,
        code: ERROR_CODES.OPEN_EVENT_CONFLICT,
        error:
          "Esiste già una serata aperta per questo locale. Chiudi prima la serata attiva per poterne aprire un'altra.",
        details: { openEventId: otherOpen },
      };
    }
  }
  await eventsRepo.updateStatus(eventId, newStatus as eventsRepo.EventStatus);

  if (newStatus === "closed") {
    // Spec amendment 2026-05-18 W2: le bozze walk-in non inviate sono volatili,
    // pulite alla chiusura. Le bozze TABLE restano in storico con status BOZZA
    // (spec §10 nota). Dopo l'update di status sopra, gli ordini superstiti sono
    // read-only (guard EVENT_NOT_OPEN su tutte le mutazioni).
    const deleted = eventOrdersRepo.deleteWalkinDraftsByEventSync(eventId);
    if (deleted > 0) {
      await db.insert(auditLog).values({
        id: randomUUID(),
        tenantId: event.tenantId,
        actorUserId: _actorUserId,
        action: "event.closed.walkin_drafts_cleanup",
        entityType: "event",
        entityId: eventId,
        metaJson: JSON.stringify({ deletedWalkinDrafts: deleted }),
        createdAt: new Date().toISOString(),
      });
    }
  }

  return { ok: true };
}
