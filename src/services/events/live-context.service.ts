/**
 * Live context guard (Step 10). Ensures an event is open before allowing live mutations.
 * Uses current DB state only; no HTTP or Next.js dependency.
 */

import * as eventsRepo from "@/repos/events.repo";
import type { Event } from "@/db/schema";

export const LIVE_CONTEXT_CODES = {
  NO_ACTIVE_EVENT: "NO_ACTIVE_EVENT",
  EVENT_NOT_OPEN: "EVENT_NOT_OPEN",
  EVENT_CLOSED: "EVENT_CLOSED",
  EVENT_NOT_FOUND: "EVENT_NOT_FOUND",
  /** draft / cancelled / stato non utilizzabile per mutazioni su serata */
  EVENT_NOT_OPERABLE: "EVENT_NOT_OPERABLE",
} as const;

export type RequireOpenEventSuccess = { ok: true; event: Event };
export type RequireOpenEventFailure = {
  ok: false;
  code: (typeof LIVE_CONTEXT_CODES)[keyof typeof LIVE_CONTEXT_CODES];
  message: string;
};

/**
 * Resolve the tenant's current open event (DB state only; no cache).
 * Fails only when no open event exists. findOpenByTenantId returns only status = 'open'.
 */
export async function requireOpenEvent(
  tenantId: string
): Promise<RequireOpenEventSuccess | RequireOpenEventFailure> {
  const event = await eventsRepo.findOpenByTenantId(tenantId);
  if (!event) {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT,
      message: "Nessun evento aperto per questo club. Apri una serata da Serate per operare.",
    };
  }
  return { ok: true, event };
}

/**
 * Ensure a specific event exists, belongs to the tenant, and is open.
 * Use when the caller supplies an explicit eventId (e.g. for mutations).
 */
export async function requireEventOpen(
  tenantId: string,
  eventId: string
): Promise<RequireOpenEventSuccess | RequireOpenEventFailure> {
  const event = await eventsRepo.getById(eventId);
  if (!event) {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_NOT_FOUND,
      message: "Evento non trovato",
    };
  }
  if (event.tenantId !== tenantId) {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_NOT_FOUND,
      message: "Evento non trovato",
    };
  }
  if (event.status === "closed") {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_CLOSED,
      message: "La serata è chiusa. Le operazioni live non sono consentite.",
    };
  }
  if (event.status !== "open") {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_NOT_OPEN,
      message: "L'evento non è aperto. Le operazioni live sono consentite solo con una serata aperta.",
    };
  }
  return { ok: true, event };
}

/**
 * Mutazioni su prenotazioni / stato live: consentite con serata **scheduled** o **open**.
 * Esclusi draft, closed, cancelled.
 */
export async function requireEventOperableForSerata(
  tenantId: string,
  eventId: string
): Promise<RequireOpenEventSuccess | RequireOpenEventFailure> {
  const event = await eventsRepo.getById(eventId);
  if (!event) {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_NOT_FOUND,
      message: "Evento non trovato",
    };
  }
  if (event.tenantId !== tenantId) {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_NOT_FOUND,
      message: "Evento non trovato",
    };
  }
  if (event.status === "closed") {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_CLOSED,
      message: "La serata è chiusa. Le operazioni non sono consentite.",
    };
  }
  if (event.status === "cancelled" || event.status === "draft") {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE,
      message:
        event.status === "draft"
          ? "La serata è in bozza: pubblicala (scheduled) o aprila prima di gestire tavoli e prenotazioni."
          : "La serata è annullata.",
    };
  }
  if (event.status !== "open" && event.status !== "scheduled") {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE,
      message: "Stato serata non valido per questa operazione.",
    };
  }
  return { ok: true, event };
}
