import "server-only";
import { randomUUID } from "crypto";
import { sqliteDb } from "@/db";
import * as formatsRepo from "@/repos/formats.repo";
import * as eventsRepo from "@/repos/events.repo";
import type { InsertEvent } from "@/repos/events.repo";
import { checkLimit } from "@/modules/core/entitlements/entitlements.service";
import { EVENT_RULES, dayKeyRome } from "@/lib/events/rules";
import { createNotification } from "@/services/notifications.service";

/**
 * NW3 — avvisa lo staff del club (in-app + push) all'apertura della serata.
 * Best-effort, fuori transazione: un fallimento non annulla l'apertura. Esclusi
 * l'attore che ha aperto (lo sa già) e gli account `customer` (non sono staff).
 */
function notifyStaffSerataAperta(
  tenantId: string,
  eventName: string,
  actorUserId: string
): void {
  try {
    const staff = sqliteDb
      .prepare(
        `SELECT DISTINCT user_id AS userId FROM memberships
          WHERE tenant_id = ? AND revoked_at IS NULL AND role != 'customer' AND user_id != ?`
      )
      .all(tenantId, actorUserId) as { userId: string }[];
    if (staff.length === 0) return;
    const tenant = sqliteDb
      .prepare(`SELECT slug FROM tenants WHERE id = ?`)
      .get(tenantId) as { slug?: string } | undefined;
    const url = tenant?.slug ? `/app/club/${tenant.slug}` : "/app";
    const label = eventName ? `«${eventName}»` : "La serata";
    for (const s of staff) {
      createNotification({
        userId: s.userId,
        type: "event_opened",
        title: "Serata aperta",
        body: `${label} è ora aperta. Buon lavoro!`,
        meta: { tenantId, eventName },
        url,
      });
    }
  } catch (err) {
    console.error("[event.service] notifyStaffSerataAperta failed:", err);
  }
}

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

const DELETABLE_STATUSES = ["draft", "scheduled"] as const;

export const ERROR_CODES = {
  EVENT_NOT_FOUND: "EVENT_NOT_FOUND",
  INVALID_TRANSITION: "INVALID_TRANSITION",
  OPEN_EVENT_CONFLICT: "OPEN_EVENT_CONFLICT",
  DELETE_NOT_ALLOWED: "DELETE_NOT_ALLOWED",
  /** Regola Tavò discoteche: una sola serata per club per giorno (vedi rules.ts). */
  EVENT_DAY_TAKEN: "EVENT_DAY_TAKEN",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  /** TS-1.1: limite events.monthly_max del piano raggiunto (409). */
  LIMIT_REACHED: "LIMIT_REACHED",
  /** TS-1.1: tenant sospeso o cancellato (423). */
  TENANT_SUSPENDED: "TENANT_SUSPENDED",
} as const;

export type TransitionError = {
  ok: false;
  code: (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
  error: string;
  details?: unknown;
};

export type TransitionSuccess = { ok: true };

/**
 * Sentinel per forzare il rollback della transazione quando l'UPDATE a `open`
 * viola l'indice UNIQUE parziale `events_one_open_per_tenant` (una sola serata
 * aperta per club). Catturata fuori → OPEN_EVENT_CONFLICT (409), mai 500.
 */
class OpenEventConflictError extends Error {
  constructor() {
    super("open event conflict");
    this.name = "OpenEventConflictError";
  }
}

/** better-sqlite3 lancia SqliteError con .code su violazione di constraint. */
function isUniqueViolation(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === "SQLITE_CONSTRAINT_UNIQUE" || code === "SQLITE_CONSTRAINT";
}

function nowIso(): string {
  return new Date().toISOString();
}

/** INSERT su audit_log (sync, dentro transazione). */
function insertAuditSync(row: {
  tenantId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  meta: Record<string, unknown>;
  createdAt: string;
}): void {
  sqliteDb
    .prepare(
      `INSERT INTO audit_log (id, tenant_id, actor_user_id, action, entity_type, entity_id, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      randomUUID(),
      row.tenantId,
      row.actorUserId,
      row.action,
      row.entityType,
      row.entityId,
      JSON.stringify(row.meta),
      row.createdAt
    );
}

/** Validazione date: ISO parseabili e fine > inizio. */
function validateDates(
  dateStart: string,
  dateEnd: string
): { ok: true } | { ok: false; error: string } {
  const startMs = Date.parse(dateStart);
  const endMs = Date.parse(dateEnd);
  if (Number.isNaN(startMs)) return { ok: false, error: "Data inizio non valida" };
  if (Number.isNaN(endMs)) return { ok: false, error: "Data fine non valida" };
  if (endMs <= startMs) return { ok: false, error: "La data di fine deve essere successiva all'inizio" };
  if (!dayKeyRome(dateStart)) return { ok: false, error: "Data inizio non valida" };
  return { ok: true };
}

/**
 * Crea una nuova serata. Atomico: il check one-event-per-day + INSERT evento +
 * INSERT audit avvengono in un'unica `sqliteDb.transaction()`. better-sqlite3 è
 * sincrono e serializza le transazioni → due create concorrenti per lo stesso
 * giorno non possono interlacciarsi (la seconda vede l'insert della prima).
 *
 * Default status `scheduled`: l'apertura passa solo dalla transition API per
 * preservare one-open-per-tenant.
 */
export async function createEvent(
  payload: CreateEventPayload,
  actorUserId: string
): Promise<
  | { ok: true; event: { id: string } & InsertEvent }
  | { ok: false; error: string; code?: (typeof ERROR_CODES)[keyof typeof ERROR_CODES] }
> {
  // Validazione date (sincrona, fuori transazione).
  const datesV = validateDates(payload.dateStart, payload.dateEnd);
  if (!datesV.ok) {
    return { ok: false, code: ERROR_CODES.VALIDATION_ERROR, error: datesV.error };
  }

  // Validazione format (lookup async, fuori transazione: non è soggetto a race).
  if (payload.formatId) {
    const format = await formatsRepo.getById(payload.formatId);
    if (!format) {
      return { ok: false, code: ERROR_CODES.VALIDATION_ERROR, error: "Format non trovato" };
    }
    if (format.tenantId !== payload.tenantId) {
      return { ok: false, code: ERROR_CODES.VALIDATION_ERROR, error: "Format non appartiene a questo club" };
    }
  }

  // TS-1.1 (G-02): limite serate/mese del piano, sul mese della data della serata.
  const monthKey = payload.dateStart.slice(0, 7);
  const eventsInMonth = (await eventsRepo.listByTenantId(payload.tenantId)).filter(
    (e) => e.dateStart.slice(0, 7) === monthKey && e.status !== "cancelled"
  ).length;
  const limitCheck = await checkLimit(payload.tenantId, "events.monthly_max", eventsInMonth);
  if (!limitCheck.ok) {
    const message =
      limitCheck.code === "LIMIT_REACHED"
        ? "Limite di serate del mese raggiunto per il piano"
        : "Account sospeso";
    return { ok: false, code: limitCheck.code as (typeof ERROR_CODES)[keyof typeof ERROR_CODES], error: message };
  }

  const id = randomUUID();
  const now = nowIso();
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

  const newDay = dayKeyRome(payload.dateStart);

  // Sentinel rollback per il conflitto "giorno occupato" rilevato dentro la tx.
  class DayTakenError extends Error {
    constructor(public conflictName: string) {
      super("day taken");
    }
  }

  try {
    const runTx = sqliteDb.transaction(() => {
      if (EVENT_RULES.oneEventPerDayPerTenant && newDay) {
        // Conflitto = serata scheduled|open dello stesso giorno (Europe/Rome).
        // Calcolo la day-key in JS perché SQLite non ha il fuso; il SELECT è
        // dentro la tx → atomico vs altre create (better-sqlite3 serializza).
        const rows = sqliteDb
          .prepare(
            `SELECT name, date_start AS dateStart FROM events
             WHERE tenant_id = ? AND status IN ('scheduled', 'open')`
          )
          .all(payload.tenantId) as { name: string; dateStart: string }[];
        const conflict = rows.find((e) => dayKeyRome(e.dateStart) === newDay);
        if (conflict) throw new DayTakenError(conflict.name);
      }

      sqliteDb
        .prepare(
          `INSERT INTO events (id, tenant_id, format_id, location_id, name, date_start, date_end, status, visibility, public_url_token, currency, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
        )
        .run(
          data.id,
          data.tenantId,
          data.formatId ?? null,
          data.locationId,
          data.name,
          data.dateStart,
          data.dateEnd,
          data.status,
          data.visibility,
          data.currency,
          data.createdAt
        );

      insertAuditSync({
        tenantId: payload.tenantId,
        actorUserId,
        action: "event.created",
        entityType: "event",
        entityId: id,
        meta: { name: payload.name },
        createdAt: now,
      });
    });
    runTx();
  } catch (e) {
    if (e instanceof DayTakenError) {
      const dayLabel = new Date(payload.dateStart).toLocaleDateString("it-IT", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        timeZone: "Europe/Rome",
      });
      return {
        ok: false,
        code: ERROR_CODES.EVENT_DAY_TAKEN,
        error: `Esiste già una serata per ${dayLabel}: "${e.conflictName}". Non puoi crearne un'altra lo stesso giorno.`,
      };
    }
    throw e;
  }

  return { ok: true, event: { ...data, formatId: data.formatId ?? null } as { id: string } & InsertEvent };
}

export type DeleteEventSuccess = { ok: true };
export type DeleteEventError = {
  ok: false;
  code: (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
  error: string;
};

/**
 * Elimina una serata. Ammesso solo su `draft`/`scheduled`. Atomico: il guard di
 * stato è nel WHERE (`status IN ('draft','scheduled')`), non solo in JS, così
 * un cambio di stato concorrente non lascia passare il delete.
 */
export async function deleteEvent(
  eventId: string,
  actorUserId: string
): Promise<DeleteEventSuccess | DeleteEventError> {
  let outcome: DeleteEventSuccess | DeleteEventError = {
    ok: false,
    code: ERROR_CODES.EVENT_NOT_FOUND,
    error: "Event not found",
  };

  const runTx = sqliteDb.transaction(() => {
    const ev = sqliteDb
      .prepare(`SELECT id, tenant_id AS tenantId, status, name FROM events WHERE id = ?`)
      .get(eventId) as { id: string; tenantId: string; status: string; name: string } | undefined;
    if (!ev) {
      outcome = { ok: false, code: ERROR_CODES.EVENT_NOT_FOUND, error: "Event not found" };
      return;
    }
    if (!DELETABLE_STATUSES.includes(ev.status as (typeof DELETABLE_STATUSES)[number])) {
      outcome = {
        ok: false,
        code: ERROR_CODES.DELETE_NOT_ALLOWED,
        error: "Solo le serate in bozza o programmate possono essere eliminate",
      };
      return;
    }
    sqliteDb
      .prepare(`DELETE FROM events WHERE id = ? AND status IN ('draft', 'scheduled')`)
      .run(eventId);
    insertAuditSync({
      tenantId: ev.tenantId,
      actorUserId,
      action: "event.deleted",
      entityType: "event",
      entityId: eventId,
      meta: { name: ev.name },
      createdAt: nowIso(),
    });
    outcome = { ok: true };
  });
  runTx();
  return outcome;
}

/**
 * Transizione di stato. Atomica: re-read stato + validazione transizione +
 * UPDATE + (eventuale) cleanup walk-in + audit, tutto in una sola
 * `sqliteDb.transaction()`.
 *
 * one-open-per-tenant: l'UPDATE a `open` può violare l'indice UNIQUE parziale
 * `events_one_open_per_tenant`; la violazione viene catturata e mappata a
 * OPEN_EVENT_CONFLICT (409), mai un 500. Su `closed`, le bozze walk-in non
 * inviate vengono eliminate nella stessa transazione (amendment 2026-05-18 W2:
 * le bozze TABLE restano per lo storico).
 */
export async function transitionEventStatus(
  eventId: string,
  newStatus: string,
  actorUserId: string
): Promise<TransitionSuccess | TransitionError> {
  let outcome: TransitionSuccess | TransitionError = {
    ok: false,
    code: ERROR_CODES.EVENT_NOT_FOUND,
    error: "Event not found",
  };
  // Catturati dentro la tx per la notifica staff post-commit (NW3, solo su `open`).
  let openedTenantId = "";
  let openedEventName = "";

  try {
    const runTx = sqliteDb.transaction(() => {
      const ev = sqliteDb
        .prepare(`SELECT id, tenant_id AS tenantId, status, name FROM events WHERE id = ?`)
        .get(eventId) as { id: string; tenantId: string; status: string; name: string } | undefined;
      if (!ev) {
        outcome = { ok: false, code: ERROR_CODES.EVENT_NOT_FOUND, error: "Event not found" };
        return;
      }
      const allowed = ALLOWED_TRANSITIONS[ev.status];
      if (!allowed?.includes(newStatus)) {
        outcome = {
          ok: false,
          code: ERROR_CODES.INVALID_TRANSITION,
          error: `Transition from ${ev.status} to ${newStatus} is not allowed`,
          details: { allowed },
        };
        return;
      }
      openedTenantId = ev.tenantId;
      openedEventName = ev.name;

      const now = nowIso();
      try {
        sqliteDb.prepare(`UPDATE events SET status = ? WHERE id = ?`).run(newStatus, eventId);
      } catch (e) {
        if (isUniqueViolation(e)) throw new OpenEventConflictError();
        throw e;
      }

      insertAuditSync({
        tenantId: ev.tenantId,
        actorUserId,
        action: "event.status_changed",
        entityType: "event",
        entityId: eventId,
        meta: { from: ev.status, to: newStatus },
        createdAt: now,
      });

      if (newStatus === "closed") {
        // Spec amendment 2026-05-18 W2: bozze walk-in non inviate volatili, pulite
        // alla chiusura. Bozze TABLE e ordini inviati restano (storico §10).
        // FK ON DELETE CASCADE su event_order_items (foreign_keys=ON in db/index.ts).
        const deleted = sqliteDb
          .prepare(
            `DELETE FROM event_orders WHERE event_id = ? AND order_type = 'WALKIN' AND status = 'BOZZA'`
          )
          .run(eventId).changes;
        if (deleted > 0) {
          insertAuditSync({
            tenantId: ev.tenantId,
            actorUserId,
            action: "event.closed.walkin_drafts_cleanup",
            entityType: "event",
            entityId: eventId,
            meta: { deletedWalkinDrafts: deleted },
            createdAt: now,
          });
        }

        // Retention idempotency (H2-gap): la serata è finita → le chiavi di dedup del
        // tenant più vecchie di 1h non servono più. Bound della crescita tabella.
        sqliteDb
          .prepare(`DELETE FROM idempotency_keys WHERE tenant_id = ? AND created_at < ?`)
          .run(ev.tenantId, Date.now() - 60 * 60 * 1000);
      }

      outcome = { ok: true };
    });
    runTx();
  } catch (e) {
    if (e instanceof OpenEventConflictError) {
      return {
        ok: false,
        code: ERROR_CODES.OPEN_EVENT_CONFLICT,
        error:
          "Esiste già una serata aperta per questo locale. Chiudi prima la serata attiva per poterne aprire un'altra.",
        details: {},
      };
    }
    throw e;
  }

  // NW3: serata appena aperta → avvisa lo staff (in-app + push), best-effort.
  if (outcome.ok && newStatus === "open") {
    notifyStaffSerataAperta(openedTenantId, openedEventName, actorUserId);
  }

  return outcome;
}
