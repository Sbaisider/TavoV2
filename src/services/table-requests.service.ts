/**
 * Table requests service (requests-only mode, no venue linkage).
 * Used when an event location has no floorplan: clubs can collect demand
 * without assigning real tables.
 *
 * PR scope: PR can create (assigned to self) and view only own requests;
 * cannot update operational status. Owner/manager/cassa can view all and
 * update operational status only during an active event.
 */

import * as eventsRepo from "@/repos/events.repo";
import * as tableRequestsRepo from "@/repos/table-requests.repo";
import * as liveContext from "@/services/events/live-context.service";

export const TABLE_REQUEST_ERROR_CODES = {
  EVENT_NOT_FOUND: "EVENT_NOT_FOUND",
  TABLE_REQUEST_NOT_FOUND: "TABLE_REQUEST_NOT_FOUND",
  FORBIDDEN: "FORBIDDEN",
  EVENT_NOT_OPEN: "EVENT_NOT_OPEN",
} as const;

/** Roles that can view all table requests for an event. PR sees only own. */
export const TABLE_REQUEST_VIEW_ROLES = ["owner", "manager", "pr", "cassa"] as const;

/** Roles that can create table requests (PR creates assigned to self). */
export const TABLE_REQUEST_CREATE_ROLES = ["owner", "manager", "pr"] as const;

/** Roles that can update operational status (only during active event). */
export const TABLE_REQUEST_STATUS_UPDATE_ROLES = ["owner", "manager", "cassa"] as const;

export type ListTableRequestsResult =
  | {
      ok: true;
      eventId: string;
      requests: Awaited<ReturnType<typeof tableRequestsRepo.listByEventId>>;
    }
  | { ok: false; code: string; message: string };

/**
 * List table requests for an event. PR sees only requests they created (createdByUserId = actorUserId).
 * Owner, manager, cassa see all.
 */
export async function listTableRequestsForEvent(
  tenantId: string,
  eventId: string,
  actorUserId: string,
  role: string
): Promise<ListTableRequestsResult> {
  const event = await eventsRepo.getById(eventId);
  if (!event || event.tenantId !== tenantId) {
    return {
      ok: false,
      code: TABLE_REQUEST_ERROR_CODES.EVENT_NOT_FOUND,
      message: "Evento non trovato",
    };
  }
  const requests =
    role === "pr"
      ? await tableRequestsRepo.listByEventIdAndCreatedBy(eventId, actorUserId)
      : await tableRequestsRepo.listByEventId(eventId);
  return { ok: true, eventId: event.id, requests };
}

export type CreateTableRequestPayload = {
  eventId: string;
  guestName?: string | null;
  peopleCount?: number | null;
  requestedZone?: string | null;
  prName?: string | null;
  expectedArrival?: string | null;
  notes?: string | null;
};

export type CreateTableRequestResult =
  | {
      ok: true;
      request: Awaited<ReturnType<typeof tableRequestsRepo.getById>>;
    }
  | { ok: false; code: string; message: string };

/**
 * Create a table request. PR creates assigned to themselves (createdByUserId = actorUserId).
 * Owner/manager create with createdByUserId = actorUserId (self).
 */
export async function createTableRequest(
  tenantId: string,
  payload: CreateTableRequestPayload,
  actorUserId: string
): Promise<CreateTableRequestResult> {
  const event = await eventsRepo.getById(payload.eventId);
  if (!event || event.tenantId !== tenantId) {
    return {
      ok: false,
      code: TABLE_REQUEST_ERROR_CODES.EVENT_NOT_FOUND,
      message: "Evento non trovato",
    };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const peopleCount =
    Number.isFinite(Number(payload.peopleCount)) && Number(payload.peopleCount) >= 0
      ? Math.round(Number(payload.peopleCount))
      : 0;

  await tableRequestsRepo.create({
    id,
    tenantId,
    eventId: event.id,
    createdByUserId: actorUserId,
    guestName: payload.guestName?.trim() || null,
    peopleCount,
    requestedZone: payload.requestedZone?.trim() || null,
    prName: payload.prName?.trim() || null,
    expectedArrival: payload.expectedArrival?.trim() || null,
    status: "PENDING",
    notes: payload.notes?.trim() || null,
    createdAt: now,
    updatedAt: now,
  });

  const request = await tableRequestsRepo.getById(id);
  return { ok: true, request };
}

export type UpdateTableRequestPayload = {
  status?: "PENDING" | "CONFIRMED" | "ARRIVED" | "CANCELLED" | "NO_SHOW";
  guestName?: string | null;
  peopleCount?: number | null;
  requestedZone?: string | null;
  notes?: string | null;
  prName?: string | null;
  expectedArrival?: string | null;
};

/** Fields a PR is allowed to update on their own table requests (customer/request-entry side only). */
const PR_ALLOWED_UPDATE_FIELDS = [
  "guestName",
  "peopleCount",
  "requestedZone",
  "notes",
  "prName",
  "expectedArrival",
] as const;

export type UpdateTableRequestResult =
  | {
      ok: true;
      request: Awaited<ReturnType<typeof tableRequestsRepo.getById>>;
    }
  | { ok: false; code: string; message: string };

/**
 * Update a table request. PR can update only their own (createdByUserId = actorUserId)
 * and cannot change operational status. Owner/manager/cassa can update status only when event is open.
 */
export async function updateTableRequest(
  tenantId: string,
  id: string,
  payload: UpdateTableRequestPayload,
  actorUserId: string,
  role: string
): Promise<UpdateTableRequestResult> {
  const existing = await tableRequestsRepo.getByIdAndTenantId(id, tenantId);
  if (!existing) {
    return {
      ok: false,
      code: TABLE_REQUEST_ERROR_CODES.TABLE_REQUEST_NOT_FOUND,
      message: "Richiesta tavolo non trovata",
    };
  }

  const canUpdateStatus = TABLE_REQUEST_STATUS_UPDATE_ROLES.includes(
    role as (typeof TABLE_REQUEST_STATUS_UPDATE_ROLES)[number]
  );
  const isPr = role === "pr";

  if (isPr) {
    if (existing.createdByUserId !== actorUserId) {
      return {
        ok: false,
        code: TABLE_REQUEST_ERROR_CODES.FORBIDDEN,
        message: "Puoi modificare solo le richieste che hai creato tu",
      };
    }
    if (payload.status !== undefined && payload.status !== existing.status) {
      return {
        ok: false,
        code: TABLE_REQUEST_ERROR_CODES.FORBIDDEN,
        message: "Il ruolo PR non può aggiornare lo stato operativo della richiesta",
      };
    }
    // PR: persist only sanitized customer/request-entry fields; ignore status and any staff-only fields.
    const now = new Date().toISOString();
    const prPatch: Parameters<typeof tableRequestsRepo.update>[1] = { updatedAt: now };
    if (payload.guestName !== undefined) prPatch.guestName = payload.guestName?.trim() || null;
    if (payload.peopleCount !== undefined) {
      const n = Number(payload.peopleCount);
      prPatch.peopleCount = Number.isFinite(n) && n >= 0 ? Math.round(n) : existing.peopleCount;
    }
    if (payload.requestedZone !== undefined) prPatch.requestedZone = payload.requestedZone?.trim() || null;
    if (payload.notes !== undefined) prPatch.notes = payload.notes?.trim() || null;
    if (payload.prName !== undefined) prPatch.prName = payload.prName?.trim() || null;
    if (payload.expectedArrival !== undefined) prPatch.expectedArrival = payload.expectedArrival?.trim() || null;
    await tableRequestsRepo.update(id, prPatch);
    const updated = await tableRequestsRepo.getById(id);
    return { ok: true, request: updated };
  }

  if (canUpdateStatus && payload.status !== undefined && payload.status !== existing.status) {
    const openCheck = await liveContext.requireEventOperableForSerata(tenantId, existing.eventId);
    if (!openCheck.ok) {
      return {
        ok: false,
        code: TABLE_REQUEST_ERROR_CODES.EVENT_NOT_OPEN,
        message:
          openCheck.code === liveContext.LIVE_CONTEXT_CODES.EVENT_CLOSED
            ? "Serata chiusa: non è possibile aggiornare lo stato operativo."
            : openCheck.code === liveContext.LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE
              ? openCheck.message
              : "Lo stato operativo non è consentito per questa serata.",
      };
    }
  }

  const now = new Date().toISOString();
  const peopleCount =
    payload.peopleCount !== undefined
      ? Number.isFinite(Number(payload.peopleCount)) && Number(payload.peopleCount) >= 0
        ? Math.round(Number(payload.peopleCount))
        : existing.peopleCount
      : existing.peopleCount;
  await tableRequestsRepo.update(id, {
    status: payload.status ?? existing.status,
    guestName: payload.guestName !== undefined ? payload.guestName?.trim() || null : existing.guestName,
    peopleCount,
    requestedZone: payload.requestedZone !== undefined ? payload.requestedZone?.trim() || null : existing.requestedZone,
    notes: payload.notes !== undefined ? payload.notes?.trim() || null : existing.notes,
    prName: payload.prName !== undefined ? payload.prName?.trim() || null : existing.prName,
    expectedArrival:
      payload.expectedArrival !== undefined
        ? payload.expectedArrival?.trim() || null
        : existing.expectedArrival,
    updatedAt: now,
  });

  const updated = await tableRequestsRepo.getById(id);
  return { ok: true, request: updated };
}

