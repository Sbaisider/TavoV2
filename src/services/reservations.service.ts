import "server-only";
/**
 * Table reservations service. Event-aware: live operations use active event;
 * historical/detail operations use explicit eventId (validated tenant ownership).
 * Step 10: create/list for active context guarded by requireOpenEvent.
 * Step 5A/6: integrity + operationalMatter via `reservation-integrity-enrichment.service` (single derivation path).
 * Step 7: at most one operational hold per (eventId, venueTableId) — see `findOperationalVenueTableHoldConflict`.
 * Step 8: business status transitions — `reservation-status-machine` + `transitionReservationStatus` + live reconcile.
 *
 * Modello v1: una sola prenotazione operativa alla volta per (evento, tavolo). Nessuno split/merge/doppio hold.
 * Nome ospite in sala: `event_table_live.guest_name` (impostato alla creazione prenotazione da payload, non riletto da `table_reservations`).
 */

import type { TableReservation } from "@/db/schema";
import { randomUUID } from "crypto";
import { db } from "@/db";
import { auditLog, tableReservations as schemaTableReservations } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { checkLimit } from "@/modules/core/entitlements/entitlements.service";
import { buildPaymentSummaryForLiveFromReservation } from "@/lib/reservation-live-display";
import { getWorkingEventForTenant } from "@/lib/active-event";
import * as eventTableLiveRepo from "@/repos/event-table-live.repo";
import * as liveContext from "@/services/events/live-context.service";
import * as eventsRepo from "@/repos/events.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import { parsePaxPaidFromJson } from "@/lib/pax-paid";
import { parsePaxPaymentMethodsFromJson } from "@/lib/pax-payment";
import { EVENT_RULES, noShowDeadlineIso, isPastNoShowDeadline } from "@/lib/events/rules";
import { isLocationInScope, type ActorLocationScope } from "@/lib/location-scope";
import {
  RESERVATION_EXPECTED_UPDATED_AT_REQUIRED_CODE,
  RESERVATION_STALE_WRITE_CODE,
} from "@/lib/optimistic-write-codes";
import { RESERVATION_NOT_FOUND_CODE } from "@/lib/reservation-error-codes";
import * as liveTableService from "@/services/live-table.service";
import {
  VENUE_TABLE_LOCATION_MISMATCH_CODE,
  VENUE_TABLE_ALREADY_HELD_CODE,
} from "@/services/club-tables-audit.service";
import {
  deriveReservationOperationalMatter,
  reservationParticipatesInOperationalLogic,
  venueTableIdHeldByOperationalReservation,
} from "@/services/reservation-operational-policy";
import {
  isReservationStatusTransitionAllowed,
  RESERVATION_NOT_OPERABLE_CODE,
  RESERVATION_STATUS_TRANSITION_INVALID_CODE,
} from "@/services/reservation-status-machine";
import {
  enrichReservationsForEvent,
  enrichSingleReservationForTenant,
  type ReservationsIntegritySummary,
  type TableReservationWithIntegrity,
} from "@/services/reservation-integrity-enrichment.service";

export type { ReservationOperationalMatter } from "@/services/reservation-operational-policy";
export {
  RESERVATION_INTEGRITY_ISSUES,
  evaluateReservationOperationalIntegrity,
  enrichSingleReservationForTenant,
  type ReservationIntegrityIssue,
  type ReservationIntegrityState,
  type TableReservationWithIntegrity,
  type ReservationsIntegritySummary,
} from "@/services/reservation-integrity-enrichment.service";

export const NO_ACTIVE_EVENT_CODE = liveContext.LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT;

/**
 * Audit best-effort (IDIOM A): scrittura async fuori da transazione, non blocca mai il chiamante.
 * Stessa forma di recordAuthEvent (src/repos/auditLog.repo.ts).
 */
async function recordReservationAudit(
  tenantId: string,
  actorUserId: string | null,
  action: string,
  entityId: string,
  meta: Record<string, unknown>
): Promise<void> {
  try {
    await db.insert(auditLog).values({
      id: randomUUID(),
      tenantId,
      actorUserId,
      action,
      entityType: "reservation",
      entityId,
      metaJson: JSON.stringify(meta),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn(`[auditLog] ${action} failed (best-effort)`, err);
  }
}

export type ListReservationsResult =
  | {
      ok: true;
      eventId: string;
      eventLocationId: string | null;
      reservations: TableReservationWithIntegrity[];
      integritySummary: ReservationsIntegritySummary;
    }
  | { ok: false; code: string; message: string };

function normalizeLocationId(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const t = String(raw).trim();
  return t === "" ? null : t;
}

/**
 * Step 6B / 6.7: only rows produced by `listReservations` / enrichment (each has canonical `operationalMatter`).
 * Do not pass plain DB rows here.
 */
export function filterOperationallyActiveReservations(
  rows: TableReservationWithIntegrity[]
): TableReservationWithIntegrity[] {
  return rows.filter((r) => reservationParticipatesInOperationalLogic(r.operationalMatter));
}

/**
 * Step 6B / 6.7: table holds use `venueTableIdHeldByOperationalReservation` (requires derived `operationalMatter`;
 * `status` refines ACTIVE into RESERVED/SEATED only — never decide holds from `status` alone).
 */
export function getVenueTableIdsWithOperationalReservationHold(
  rows: TableReservationWithIntegrity[]
): Set<string> {
  const ids = new Set<string>();
  for (const r of rows) {
    if (venueTableIdHeldByOperationalReservation(r.operationalMatter, r.status)) {
      ids.add(r.venueTableId);
    }
  }
  return ids;
}

/**
 * Step 7 — Detect whether another reservation already **operationally holds** this table for this event.
 *
 * Policy: only rows where `venueTableIdHeldByOperationalReservation(operationalMatter, status)` is true block
 * a new hold. INVALID/HISTORICAL and CANCELLED (operational matter) do not block. Not inferred from `status` alone.
 *
 * Use `excludeReservationId` when updating an existing row so the row does not conflict with itself.
 */
export async function findOperationalVenueTableHoldConflict(input: {
  tenantId: string;
  eventId: string;
  venueTableId: string;
  excludeReservationId?: string;
}): Promise<
  { conflict: false } | { conflict: true; holdingReservationId: string }
> {
  const event = await eventsRepo.getById(input.eventId);
  if (!event || event.tenantId !== input.tenantId) {
    return { conflict: false };
  }
  const raw = await tableReservationsRepo.listByTenantEventAndVenueTable(
    input.tenantId,
    input.eventId,
    input.venueTableId
  );
  if (raw.length === 0) {
    return { conflict: false };
  }
  const { reservations } = await enrichReservationsForEvent(input.tenantId, event, raw);
  for (const r of reservations) {
    if (input.excludeReservationId && r.id === input.excludeReservationId) {
      continue;
    }
    if (venueTableIdHeldByOperationalReservation(r.operationalMatter, r.status)) {
      return { conflict: true, holdingReservationId: r.id };
    }
  }
  return { conflict: false };
}

/**
 * List reservations for a tenant (read-only). Does not require an open event.
 * - If eventId is provided: load that event, enforce tenant scope, allow read for scheduled/open/closed.
 * - If eventId is omitted: resolve preferred readable event (open > latest scheduled > latest closed); if none, return empty list.
 * Step 5A: each row includes `integrityState` / `integrityIssues`; Step 6: `operationalMatter` always derived in enrichment.
 */
function emptyListReservationsResult(): ListReservationsResult {
  return {
    ok: true,
    eventId: "",
    eventLocationId: null,
    reservations: [],
    integritySummary: {
      eventLocationId: null,
      validCount: 0,
      invalidCount: 0,
      historicalReservationCount: 0,
      operationalActiveReservationCount: 0,
      cancelledReservationCount: 0,
      venueTableIdsWithOperationalHold: [],
    },
  };
}

/**
 * @param actorScope SC2 — when LIMITED and the resolved event is out of the actor's location
 *   scope, return an empty list (decision D3: lists are filtered/empty, not 403).
 */
export async function listReservations(
  tenantId: string,
  eventId?: string | null,
  actorScope?: ActorLocationScope
): Promise<ListReservationsResult> {
  if (eventId) {
    const event = await eventsRepo.getById(eventId);
    if (!event) {
      return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
    }
    if (event.tenantId !== tenantId) {
      return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
    }
    if (actorScope && !isLocationInScope(actorScope, event.locationId)) {
      return emptyListReservationsResult();
    }
    const raw = await tableReservationsRepo.listByEventId(eventId);
    const { reservations, integritySummary } = await enrichReservationsForEvent(tenantId, event, raw);
    return {
      ok: true,
      eventId: event.id,
      eventLocationId: normalizeLocationId(event.locationId),
      reservations,
      integritySummary,
    };
  }

  const preferred = await eventsRepo.findPreferredReadableEventByTenantId(tenantId);
  if (!preferred) {
    return emptyListReservationsResult();
  }
  if (actorScope && !isLocationInScope(actorScope, preferred.locationId)) {
    return emptyListReservationsResult();
  }
  const raw = await tableReservationsRepo.listByEventId(preferred.id);
  const { reservations, integritySummary } = await enrichReservationsForEvent(
    tenantId,
    preferred,
    raw
  );
  return {
    ok: true,
    eventId: preferred.id,
    eventLocationId: normalizeLocationId(preferred.locationId),
    reservations,
    integritySummary,
  };
}

export const PAX_PAYMENT_METHODS = ["carta", "contanti"] as const;
export type PaxPaymentMethod = (typeof PAX_PAYMENT_METHODS)[number];

function normalizePaxPaymentJson(
  pax: number,
  raw: unknown
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (pax <= 0) {
    return { ok: true, value: null };
  }
  if (raw === undefined || raw === null) {
    return {
      ok: true,
      value: JSON.stringify(Array<PaxPaymentMethod>(pax).fill("contanti")),
    };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, message: "paxPaymentMethods deve essere un array" };
  }
  if (raw.length !== pax) {
    return {
      ok: false,
      message: `paxPaymentMethods deve contenere esattamente ${pax} valori (uno per ogni pax)`,
    };
  }
  const out: PaxPaymentMethod[] = [];
  for (let i = 0; i < pax; i++) {
    const m = raw[i];
    if (m !== "carta" && m !== "contanti") {
      return {
        ok: false,
        message: 'Ogni pagamento deve essere "carta" o "contanti"',
      };
    }
    out.push(m);
  }
  return { ok: true, value: JSON.stringify(out) };
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizePaxPricesJson(
  pax: number,
  raw: unknown
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (pax <= 0) {
    return { ok: true, value: null };
  }
  if (raw === undefined || raw === null) {
    return { ok: true, value: JSON.stringify(Array(pax).fill(0)) };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, message: "paxPrices deve essere un array" };
  }
  if (raw.length !== pax) {
    return {
      ok: false,
      message: `paxPrices deve contenere esattamente ${pax} valori (uno per ogni pax)`,
    };
  }
  const out: number[] = [];
  for (let i = 0; i < pax; i++) {
    const v = raw[i];
    const n = typeof v === "number" && !Number.isNaN(v) ? v : Number(v);
    if (!Number.isFinite(n) || n < 0) {
      return {
        ok: false,
        message: "Ogni prezzo deve essere un numero ≥ 0",
      };
    }
    if (n > 1_000_000) {
      return { ok: false, message: "Prezzo non valido (troppo alto)" };
    }
    out.push(roundMoney(n));
  }
  return { ok: true, value: JSON.stringify(out) };
}

function normalizePaxPaidJson(
  pax: number,
  raw: unknown
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (pax <= 0) {
    return { ok: true, value: null };
  }
  if (raw === undefined || raw === null) {
    return { ok: true, value: JSON.stringify(Array(pax).fill(false)) };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, message: "paxPaid deve essere un array" };
  }
  if (raw.length !== pax) {
    return {
      ok: false,
      message: `paxPaid deve contenere esattamente ${pax} valori (uno per ogni pax)`,
    };
  }
  const out: boolean[] = [];
  for (let i = 0; i < pax; i++) {
    const v = raw[i];
    out.push(v === true || v === 1 || v === "1");
  }
  return { ok: true, value: JSON.stringify(out) };
}

function parsePaxPricesArrayFromStoredJson(
  json: string | null | undefined,
  pax: number
): number[] {
  if (pax <= 0) return [];
  if (!json?.trim()) return Array.from({ length: pax }, () => 0);
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return Array.from({ length: pax }, () => 0);
    const out: number[] = [];
    for (let i = 0; i < pax; i++) {
      const v = arr[i];
      const n = typeof v === "number" && !Number.isNaN(v) ? v : Number(v);
      out.push(Number.isFinite(n) && n >= 0 ? roundMoney(n) : 0);
    }
    return out;
  } catch {
    return Array.from({ length: pax }, () => 0);
  }
}

/** After `pax` changes without a new payment breakdown: trim/pad from existing JSON. */
function coalescePaxPaymentJsonAfterPaxChange(
  oldPax: number,
  oldJson: string | null | undefined,
  newPax: number
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (newPax <= 0) {
    return { ok: true, value: null };
  }
  const prev = parsePaxPaymentMethodsFromJson(oldJson, Math.max(0, oldPax));
  const resized: PaxPaymentMethod[] = [];
  for (let i = 0; i < newPax; i++) {
    resized.push(i < prev.length ? prev[i]! : "contanti");
  }
  return normalizePaxPaymentJson(newPax, resized);
}

function coalescePaxPricesJsonAfterPaxChange(
  oldPax: number,
  oldJson: string | null | undefined,
  newPax: number
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (newPax <= 0) {
    return { ok: true, value: null };
  }
  const prev = parsePaxPricesArrayFromStoredJson(oldJson, Math.max(0, oldPax));
  const resized: number[] = [];
  for (let i = 0; i < newPax; i++) {
    resized.push(i < prev.length ? prev[i]! : 0);
  }
  return normalizePaxPricesJson(newPax, resized);
}

function coalescePaxPaidJsonAfterPaxChange(
  oldPax: number,
  oldJson: string | null | undefined,
  newPax: number
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (newPax <= 0) {
    return { ok: true, value: null };
  }
  const prev = parsePaxPaidFromJson(oldJson, Math.max(0, oldPax));
  const resized: boolean[] = [];
  for (let i = 0; i < newPax; i++) {
    resized.push(i < prev.length ? prev[i]! : false);
  }
  return normalizePaxPaidJson(newPax, resized);
}

function trimDetailString(value: string | null | undefined): string | null {
  if (value == null) return null;
  const t = String(value).trim();
  return t === "" ? null : t;
}

function reservationDetailSnapshotEqual(
  row: TableReservation,
  next: {
    venueTableId: string;
    guestName: string | null;
    pax: number;
    notes: string | null;
    prName: string | null;
    zone: string | null;
    paxPaymentJson: string | null;
    paxPricesJson: string | null;
    paxPaidJson: string | null;
  }
): boolean {
  return (
    row.venueTableId === next.venueTableId &&
    row.guestName === next.guestName &&
    row.pax === next.pax &&
    row.notes === next.notes &&
    row.prName === next.prName &&
    row.zone === next.zone &&
    (row.paxPaymentJson ?? null) === (next.paxPaymentJson ?? null) &&
    (row.paxPricesJson ?? null) === (next.paxPricesJson ?? null) &&
    (row.paxPaidJson ?? null) === (next.paxPaidJson ?? null)
  );
}

export type CreateReservationPayload = {
  venueTableId: string;
  guestName?: string | null;
  pax?: number | null;
  notes?: string | null;
  eventId?: string | null;
  /** Nome PR (testo libero; account PR in seguito). */
  prName?: string | null;
  /** Zona operativa (testo libero). */
  zone?: string | null;
  /** Un elemento per ogni pax quando pax > 0. */
  paxPaymentMethods?: PaxPaymentMethod[] | null;
  /** Importo EUR per ogni pax (stessa lunghezza di `pax`). */
  paxPrices?: number[] | null;
  /** Incasso registrato per ogni pax (stessa lunghezza di `pax`). */
  paxPaid?: boolean[] | null;
};

export type CreateReservationResult =
  | { ok: true; reservation: TableReservationWithIntegrity }
  | { ok: false; code: string; message: string; currentUpdatedAt?: string };

/**
 * Create a reservation. If eventId is provided, require that event to be open.
 * If eventId is absent, require active open event. Validate venueTable belongs to tenant.
 * Step 10: no mutation when event is scheduled or closed.
 */
export async function createReservation(
  tenantId: string,
  payload: CreateReservationPayload,
  actorUserId: string | null
): Promise<CreateReservationResult> {
  // TS-1.1 (G-02): limite prenotazioni/mese del piano (mese corrente, createdAt).
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const monthCount = (
    db
      .select({ id: schemaTableReservations.id })
      .from(schemaTableReservations)
      .where(
        and(
          eq(schemaTableReservations.tenantId, tenantId),
          sql`${schemaTableReservations.createdAt} LIKE ${monthPrefix + "%"}`
        )
      )
      .all() as { id: string }[]
  ).length;
  const limitCheck = await checkLimit(tenantId, "reservations.monthly_max", monthCount);
  if (!limitCheck.ok) {
    return {
      ok: false,
      code: limitCheck.code,
      message:
        limitCheck.code === "LIMIT_REACHED"
          ? "Limite di prenotazioni del mese raggiunto per il piano"
          : "Account sospeso",
    };
  }

  let eventId: string;
  let eventLocationId: string;

  if (payload.eventId) {
    const required = await liveContext.requireEventOperableForSerata(tenantId, payload.eventId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    eventId = required.event.id;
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
    eventId = required.event.id;
    eventLocationId = required.event.locationId;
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

  const holdConflict = await findOperationalVenueTableHoldConflict({
    tenantId,
    eventId,
    venueTableId: payload.venueTableId,
  });
  if (holdConflict.conflict) {
    return {
      ok: false,
      code: VENUE_TABLE_ALREADY_HELD_CODE,
      message:
        `Il tavolo è già tenuto da un'altra prenotazione operativa per questo evento (eventId=${eventId}, venueTableId=${payload.venueTableId}).`,
    };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const pax = Number.isFinite(Number(payload.pax)) && Number(payload.pax) >= 0
    ? Math.round(Number(payload.pax))
    : 0;

  const paxPay = normalizePaxPaymentJson(pax, payload.paxPaymentMethods);
  if (!paxPay.ok) {
    return { ok: false, code: "BAD_REQUEST", message: paxPay.message };
  }

  const paxPrices = normalizePaxPricesJson(pax, payload.paxPrices);
  if (!paxPrices.ok) {
    return { ok: false, code: "BAD_REQUEST", message: paxPrices.message };
  }

  const paxPaid = normalizePaxPaidJson(pax, payload.paxPaid);
  if (!paxPaid.ok) {
    return { ok: false, code: "BAD_REQUEST", message: paxPaid.message };
  }

  const prName = payload.prName?.trim() || null;
  const zone = payload.zone?.trim() || null;

  await tableReservationsRepo.create({
    id,
    tenantId,
    eventId,
    venueTableId: payload.venueTableId,
    guestName: payload.guestName?.trim() || null,
    pax,
    status: "RESERVED",
    notes: payload.notes?.trim() || null,
    prName,
    zone,
    paxPaymentJson: paxPay.value,
    paxPricesJson: paxPrices.value,
    paxPaidJson: paxPaid.value,
    createdAt: now,
    updatedAt: now,
  });

  const paymentSummary = buildPaymentSummaryForLiveFromReservation(pax, paxPay.value, paxPrices.value);

  const liveSynced = await liveTableService.setReservedFromReservation(tenantId, id, {
    peopleCount: pax,
    notes: payload.notes?.trim() || null,
    guestName: payload.guestName?.trim() || null,
    prName,
    paymentSummary,
  });
  if (!liveSynced) {
    await tableReservationsRepo.deleteById(id);
    return {
      ok: false,
      code: VENUE_TABLE_LOCATION_MISMATCH_CODE,
      message:
        "Impossibile sincronizzare lo stato live: sede tavolo diversa dalla sede evento.",
    };
  }

  const row = await tableReservationsRepo.getById(id);
  if (!row) {
    return { ok: false, code: "INTERNAL", message: "Prenotazione non recuperata dopo creazione" };
  }

  await recordReservationAudit(tenantId, actorUserId, "reservation.created", id, {
    eventId,
    venueTableId: payload.venueTableId,
    pax,
    guestName: payload.guestName?.trim() || null,
    prName,
    zone,
  });

  return { ok: true, reservation: await enrichSingleReservationForTenant(tenantId, row) };
}

/**
 * Dopo spostamento o eliminazione, ricalcola la riga live del tavolo in base alle prenotazioni rimanenti.
 */
export async function reconcileLiveForVenueTableInEvent(
  tenantId: string,
  eventId: string,
  venueTableId: string
): Promise<boolean> {
  const rows = await tableReservationsRepo.listByTenantEventAndVenueTable(
    tenantId,
    eventId,
    venueTableId
  );
  for (const r of rows) {
    const enriched = await enrichSingleReservationForTenant(tenantId, r);
    if (venueTableIdHeldByOperationalReservation(enriched.operationalMatter, enriched.status)) {
      return liveTableService.reconcileLiveRowForReservation(tenantId, r);
    }
  }
  return liveTableService.clearLiveHoldForVenueTable(tenantId, eventId, venueTableId);
}

/** Chiavi dettaglio il cui invio nel JSON del PATCH definisce l’aggiornamento (Task 5.3). */
export const UPDATE_RESERVATION_PATCH_DETAIL_KEYS = [
  "guestName",
  "pax",
  "notes",
  "prName",
  "zone",
  "paxPaymentMethods",
  "paxPrices",
  "paxPaid",
] as const;

export type UpdateReservationPatchDetailKey = (typeof UPDATE_RESERVATION_PATCH_DETAIL_KEYS)[number];

/**
 * PATCH non distruttiva: `detailKeys` deve elencare le chiavi realmente presenti nel body JSON;
 * campi assenti non modificano il DB. `venueTableId` è sempre richiesto dalla route e viene sempre applicato.
 */
export type UpdateReservationPayload = {
  venueTableId: string;
  /** Token ottimistico: deve coincidere con `table_reservations.updated_at` al momento della write (Task 5.4). */
  expectedUpdatedAt: string;
  detailKeys: ReadonlySet<UpdateReservationPatchDetailKey>;
  details: {
    guestName?: string | null;
    pax?: number;
    notes?: string | null;
    prName?: string | null;
    zone?: string | null;
    paxPaymentMethods?: PaxPaymentMethod[] | null;
    paxPrices?: number[] | null;
    paxPaid?: boolean[] | null;
  };
};

export async function updateReservation(
  tenantId: string,
  reservationId: string,
  payload: UpdateReservationPayload
): Promise<CreateReservationResult> {
  const row = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!row) {
    return { ok: false, code: RESERVATION_NOT_FOUND_CODE, message: "Prenotazione non trovata" };
  }

  const operable = await liveContext.requireEventOperableForSerata(tenantId, row.eventId);
  if (!operable.ok) {
    return { ok: false, code: operable.code, message: operable.message };
  }

  const enriched = await enrichSingleReservationForTenant(tenantId, row);
  if (enriched.operationalMatter !== "ACTIVE") {
    return {
      ok: false,
      code: RESERVATION_NOT_OPERABLE_CODE,
      message:
        "Impossibile modificare questa prenotazione (non operativa o annullata).",
    };
  }

  const expected = payload.expectedUpdatedAt.trim();
  if (!expected) {
    return {
      ok: false,
      code: RESERVATION_EXPECTED_UPDATED_AT_REQUIRED_CODE,
      message: "expectedUpdatedAt è obbligatorio per aggiornare la prenotazione.",
    };
  }

  const event = await eventsRepo.getById(row.eventId);
  if (!event || event.tenantId !== tenantId) {
    return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
  }
  const eventLocationId = normalizeLocationId(event.locationId);

  const venueTableId = payload.venueTableId.trim();
  if (!venueTableId) {
    return { ok: false, code: "BAD_REQUEST", message: "venueTableId è obbligatorio" };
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

  const { detailKeys, details } = payload;

  const effectivePax = detailKeys.has("pax")
    ? Math.round(Number(details.pax))
    : row.pax;

  if (detailKeys.has("pax")) {
    if (!Number.isFinite(details.pax) || details.pax! < 0) {
      return { ok: false, code: "BAD_REQUEST", message: "pax non valido" };
    }
  }

  const guestName = detailKeys.has("guestName")
    ? trimDetailString(details.guestName ?? null)
    : row.guestName;
  const notes = detailKeys.has("notes") ? trimDetailString(details.notes ?? null) : row.notes;
  const prName = detailKeys.has("prName") ? trimDetailString(details.prName ?? null) : row.prName;
  const zone = detailKeys.has("zone") ? trimDetailString(details.zone ?? null) : row.zone;

  let paxPay: { ok: true; value: string | null } | { ok: false; message: string };
  if (detailKeys.has("paxPaymentMethods")) {
    paxPay = normalizePaxPaymentJson(effectivePax, details.paxPaymentMethods);
  } else if (detailKeys.has("pax")) {
    paxPay = coalescePaxPaymentJsonAfterPaxChange(row.pax, row.paxPaymentJson, effectivePax);
  } else {
    paxPay = { ok: true, value: row.paxPaymentJson ?? null };
  }
  if (!paxPay.ok) {
    return { ok: false, code: "BAD_REQUEST", message: paxPay.message };
  }

  let paxPricesNorm: { ok: true; value: string | null } | { ok: false; message: string };
  if (detailKeys.has("paxPrices")) {
    paxPricesNorm = normalizePaxPricesJson(effectivePax, details.paxPrices);
  } else if (detailKeys.has("pax")) {
    paxPricesNorm = coalescePaxPricesJsonAfterPaxChange(row.pax, row.paxPricesJson, effectivePax);
  } else {
    paxPricesNorm = { ok: true, value: row.paxPricesJson ?? null };
  }
  if (!paxPricesNorm.ok) {
    return { ok: false, code: "BAD_REQUEST", message: paxPricesNorm.message };
  }

  let paxPaidNorm: { ok: true; value: string | null } | { ok: false; message: string };
  if (detailKeys.has("paxPaid")) {
    paxPaidNorm = normalizePaxPaidJson(effectivePax, details.paxPaid);
  } else if (detailKeys.has("pax")) {
    paxPaidNorm = coalescePaxPaidJsonAfterPaxChange(row.pax, row.paxPaidJson, effectivePax);
  } else {
    paxPaidNorm = { ok: true, value: row.paxPaidJson ?? null };
  }
  if (!paxPaidNorm.ok) {
    return { ok: false, code: "BAD_REQUEST", message: paxPaidNorm.message };
  }

  const oldVenueTableId = row.venueTableId;
  const venueTableChanged = oldVenueTableId !== venueTableId;

  if (venueTableChanged) {
    const holdConflict = await findOperationalVenueTableHoldConflict({
      tenantId,
      eventId: row.eventId,
      venueTableId,
      excludeReservationId: reservationId,
    });
    if (holdConflict.conflict) {
      return {
        ok: false,
        code: VENUE_TABLE_ALREADY_HELD_CODE,
        message:
          `Il tavolo è già tenuto da un'altra prenotazione operativa per questo evento (eventId=${row.eventId}, venueTableId=${venueTableId}).`,
      };
    }
  }

  const snapshot: TableReservation = { ...row };
  const updatedAt = new Date().toISOString();

  const nextDetails = {
    venueTableId,
    guestName,
    pax: effectivePax,
    notes,
    prName,
    zone,
    paxPaymentJson: paxPay.value,
    paxPricesJson: paxPricesNorm.value,
    paxPaidJson: paxPaidNorm.value,
  };

  if (reservationDetailSnapshotEqual(row, nextDetails)) {
    const fresh = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
    if (!fresh) {
      return { ok: false, code: RESERVATION_NOT_FOUND_CODE, message: "Prenotazione non trovata" };
    }
    if (fresh.updatedAt !== expected) {
      return {
        ok: false,
        code: RESERVATION_STALE_WRITE_CODE,
        message: "Prenotazione modificata da un altro client o processo. Ricarica e riprova.",
        currentUpdatedAt: fresh.updatedAt,
      };
    }
    return { ok: true, reservation: await enrichSingleReservationForTenant(tenantId, fresh) };
  }

  const updatedApplied = await tableReservationsRepo.updateDetailsForTenantIfExpectedUpdatedAt(
    reservationId,
    tenantId,
    expected,
    {
      ...nextDetails,
      updatedAt,
    }
  );

  if (!updatedApplied) {
    const fresh = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
    return {
      ok: false,
      code: RESERVATION_STALE_WRITE_CODE,
      message: "Prenotazione modificata da un altro client o processo. Ricarica e riprova.",
      currentUpdatedAt: fresh?.updatedAt ?? "",
    };
  }

  const updated = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!updated) {
    return { ok: false, code: "INTERNAL", message: "Prenotazione non recuperata dopo aggiornamento" };
  }

  const liveOk = await liveTableService.reconcileLiveRowForReservation(tenantId, updated);
  if (!liveOk) {
    await tableReservationsRepo.updateDetailsForTenant(reservationId, tenantId, {
      venueTableId: snapshot.venueTableId,
      guestName: snapshot.guestName,
      pax: snapshot.pax,
      notes: snapshot.notes,
      prName: snapshot.prName,
      zone: snapshot.zone,
      paxPaymentJson: snapshot.paxPaymentJson,
      paxPricesJson: snapshot.paxPricesJson,
      paxPaidJson: snapshot.paxPaidJson,
      updatedAt: new Date().toISOString(),
    });
    return {
      ok: false,
      code: VENUE_TABLE_LOCATION_MISMATCH_CODE,
      message:
        "Impossibile sincronizzare lo stato live: sede tavolo diversa dalla sede evento.",
    };
  }

  if (venueTableChanged) {
    await reconcileLiveForVenueTableInEvent(tenantId, row.eventId, oldVenueTableId);
  }

  const finalRow = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!finalRow) {
    return { ok: false, code: "INTERNAL", message: "Prenotazione non recuperata dopo riconciliazione" };
  }

  return { ok: true, reservation: await enrichSingleReservationForTenant(tenantId, finalRow) };
}

export type DeleteReservationResult =
  | { ok: true; eventId: string; venueTableId: string }
  | { ok: false; code: string; message: string };

export async function deleteReservation(
  tenantId: string,
  reservationId: string,
  actorUserId: string | null
): Promise<DeleteReservationResult> {
  const row = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!row) {
    return { ok: false, code: RESERVATION_NOT_FOUND_CODE, message: "Prenotazione non trovata" };
  }

  const operable = await liveContext.requireEventOperableForSerata(tenantId, row.eventId);
  if (!operable.ok) {
    return { ok: false, code: operable.code, message: operable.message };
  }

  const eventId = row.eventId;
  const venueTableId = row.venueTableId;

  const deleted = await tableReservationsRepo.deleteByIdAndTenantId(reservationId, tenantId);
  if (!deleted) {
    return { ok: false, code: "INTERNAL", message: "Eliminazione non applicata" };
  }

  await recordReservationAudit(tenantId, actorUserId, "reservation.deleted", reservationId, {
    eventId,
    venueTableId,
    status: row.status,
    guestName: row.guestName,
    pax: row.pax,
  });

  await reconcileLiveForVenueTableInEvent(tenantId, eventId, venueTableId);
  return { ok: true, eventId, venueTableId };
}

/**
 * Dopo una PATCH su `event_table_live` dalla piantina, allinea `table_reservations` operativa
 * e riconcilia il live dalla prenotazione (stesso percorso di `reconcileLiveRowForReservation`).
 */
export async function syncOperationalReservationFromVenueLive(
  tenantId: string,
  eventId: string,
  venueTableId: string
): Promise<void> {
  const live = await eventTableLiveRepo.getByEventAndVenueTable(eventId, venueTableId);
  if (!live || live.tenantId !== tenantId) return;

  const raw = await tableReservationsRepo.listByTenantEventAndVenueTable(tenantId, eventId, venueTableId);
  let operational: TableReservationWithIntegrity | null = null;
  for (const r of raw) {
    const enriched = await enrichSingleReservationForTenant(tenantId, r);
    if (venueTableIdHeldByOperationalReservation(enriched.operationalMatter, enriched.status)) {
      operational = enriched;
      break;
    }
  }

  if (!operational) return;

  const now = new Date().toISOString();

  if (live.liveStatus === "FREE") {
    if (operational.status === "CANCELLED") return;
    if (!isReservationStatusTransitionAllowed(operational.status, "CANCELLED")) return;
    await tableReservationsRepo.updateStatusForTenant(operational.id, tenantId, "CANCELLED", now);
    const updated = await tableReservationsRepo.getByIdAndTenantId(operational.id, tenantId);
    if (updated) await liveTableService.reconcileLiveRowForReservation(tenantId, updated);
    return;
  }

  let current = operational;

  if (live.liveStatus === "ACTIVE" && operational.status === "RESERVED") {
    if (isReservationStatusTransitionAllowed("RESERVED", "SEATED")) {
      await tableReservationsRepo.updateStatusForTenant(operational.id, tenantId, "SEATED", now);
      const after = await tableReservationsRepo.getByIdAndTenantId(operational.id, tenantId);
      if (after) current = await enrichSingleReservationForTenant(tenantId, after);
    }
  }

  const guestName = live.guestName ?? null;
  const pax = Math.max(0, live.peopleCount ?? 0);
  const notes = live.notes ?? null;
  const prName = live.prName ?? null;

  await tableReservationsRepo.updateDetailsForTenant(current.id, tenantId, {
    venueTableId,
    guestName,
    pax,
    notes,
    prName,
    zone: current.zone ?? null,
    paxPaymentJson: current.paxPaymentJson,
    paxPricesJson: current.paxPricesJson,
    paxPaidJson: current.paxPaidJson,
    updatedAt: new Date().toISOString(),
  });

  const merged = await tableReservationsRepo.getByIdAndTenantId(current.id, tenantId);
  if (!merged) return;
  await liveTableService.reconcileLiveRowForReservation(tenantId, merged);
}

export { RESERVATION_NOT_FOUND_CODE };

export type TransitionReservationStatusResult = CreateReservationResult;

/**
 * Step 8: apply an allowed business status transition, enforce hold conflict when a transition **newly**
 * acquires an operational table hold, sync live via `reconcileLiveRowForReservation` (hold / ACTIVE / FREE).
 * Requires the reservation’s event to be open. HISTORICAL rows are not operable.
 */
export async function transitionReservationStatus(
  tenantId: string,
  reservationId: string,
  targetStatus: TableReservation["status"],
  expectedUpdatedAt: string,
  actorUserId: string | null
): Promise<TransitionReservationStatusResult> {
  const expected = expectedUpdatedAt.trim();
  if (!expected) {
    return {
      ok: false,
      code: RESERVATION_EXPECTED_UPDATED_AT_REQUIRED_CODE,
      message: "expectedUpdatedAt è obbligatorio per cambiare lo stato della prenotazione.",
    };
  }

  const row = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!row) {
    return {
      ok: false,
      code: RESERVATION_NOT_FOUND_CODE,
      message: "Prenotazione non trovata",
    };
  }

  const operable = await liveContext.requireEventOperableForSerata(tenantId, row.eventId);
  if (!operable.ok) {
    return { ok: false, code: operable.code, message: operable.message };
  }

  const enriched = await enrichSingleReservationForTenant(tenantId, row);
  if (enriched.operationalMatter === "HISTORICAL") {
    return {
      ok: false,
      code: RESERVATION_NOT_OPERABLE_CODE,
      message:
        "Prenotazione non operativa (incoerenza sede/tavolo); impossibile cambiare stato finché resta storica.",
    };
  }

  if (!isReservationStatusTransitionAllowed(enriched.status, targetStatus)) {
    return {
      ok: false,
      code: RESERVATION_STATUS_TRANSITION_INVALID_CODE,
      message: `Transizione di stato non consentita (${enriched.status} → ${targetStatus}).`,
    };
  }

  const matterAfter = deriveReservationOperationalMatter(
    enriched.integrityState,
    targetStatus
  );
  const beforeHold = venueTableIdHeldByOperationalReservation(
    enriched.operationalMatter,
    enriched.status
  );
  const afterHold = venueTableIdHeldByOperationalReservation(matterAfter, targetStatus);
  if (afterHold && !beforeHold) {
    const holdConflict = await findOperationalVenueTableHoldConflict({
      tenantId,
      eventId: row.eventId,
      venueTableId: row.venueTableId,
      excludeReservationId: reservationId,
    });
    if (holdConflict.conflict) {
      return {
        ok: false,
        code: VENUE_TABLE_ALREADY_HELD_CODE,
        message:
          `Il tavolo è già tenuto da un'altra prenotazione operativa per questo evento (eventId=${row.eventId}, venueTableId=${row.venueTableId}).`,
      };
    }
  }

  const previousStatus = row.status;
  const updatedAt = new Date().toISOString();
  const statusApplied = await tableReservationsRepo.updateStatusForTenantIfExpectedUpdatedAt(
    reservationId,
    tenantId,
    expected,
    targetStatus,
    updatedAt
  );

  if (!statusApplied) {
    const fresh = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
    return {
      ok: false,
      code: RESERVATION_STALE_WRITE_CODE,
      message: "Prenotazione modificata da un altro client o processo. Ricarica e riprova.",
      currentUpdatedAt: fresh?.updatedAt ?? "",
    };
  }

  const updated = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!updated || updated.status !== targetStatus) {
    return { ok: false, code: "INTERNAL", message: "Aggiornamento stato non applicato" };
  }

  const liveOk = await liveTableService.reconcileLiveRowForReservation(tenantId, updated);
  if (!liveOk) {
    await tableReservationsRepo.updateStatusForTenant(
      reservationId,
      tenantId,
      previousStatus,
      new Date().toISOString()
    );
    return {
      ok: false,
      code: VENUE_TABLE_LOCATION_MISMATCH_CODE,
      message:
        "Impossibile sincronizzare lo stato live dopo il cambio stato (sede tavolo / evento).",
    };
  }

  await recordReservationAudit(tenantId, actorUserId, "reservation.status_changed", reservationId, {
    previousStatus,
    targetStatus,
    eventId: row.eventId,
    venueTableId: row.venueTableId,
  });

  return { ok: true, reservation: await enrichSingleReservationForTenant(tenantId, updated) };
}

export type AutoNoShowSweepResult = {
  /** Quante prenotazioni RESERVED scadute sono diventate NO_SHOW in questa passata. */
  swept: number;
  reservationIds: string[];
  /** Deadline calcolata (`date_start` + grace); null se l'evento non ha una data valida. */
  deadlineIso: string | null;
};

/**
 * T1 — No-show automatico (lazy check, eseguito all'apertura della pagina serata).
 *
 * Marca `NO_SHOW` ogni prenotazione ancora `RESERVED` quando `now` ha superato
 * `date_start + EVENT_RULES.noShowGraceMinutes`. Solo RESERVED: una prenotazione
 * `SEATED` (cliente arrivato) non è mai una mancata presentazione, anche se la
 * macchina a stati consentirebbe SEATED→NO_SHOW.
 *
 * Riusa `transitionReservationStatus` per riga (passando l'`updated_at` corrente
 * come token ottimistico) così da mantenere intatti rilascio tavolo, riconciliazione
 * live e derivazione matter. Una riga modificata in concomitanza (token stale) viene
 * semplicemente saltata e ripresa alla passata successiva.
 *
 * Best-effort: scrive una entry `audit_log` per ogni riga marcata, per distinguere il
 * no-show di sistema da quello impostato manualmente dall'operatore (che non logga).
 * Nessuno scheduler/cron esiste nel progetto: il trigger è l'apertura della serata.
 */
export async function autoNoShowOverdueReservations(
  tenantId: string,
  event: { id: string; tenantId: string; status: string; dateStart: string },
  opts: { actorUserId?: string | null; now?: string } = {}
): Promise<AutoNoShowSweepResult> {
  const empty: AutoNoShowSweepResult = { swept: 0, reservationIds: [], deadlineIso: null };
  if (event.tenantId !== tenantId) return empty;
  // Solo serate operabili: `transitionReservationStatus` rifiuterebbe comunque le altre.
  if (event.status !== "open") return empty;

  const deadlineIso = noShowDeadlineIso(event.dateStart);
  if (!deadlineIso) return empty;

  const nowIso = opts.now ?? new Date().toISOString();
  if (!isPastNoShowDeadline(event.dateStart, nowIso)) {
    return { swept: 0, reservationIds: [], deadlineIso };
  }

  const rows = await tableReservationsRepo.listByEventId(event.id);
  // Solo prenotazioni RESERVED **esistenti prima della deadline** sono candidate no-show.
  // Una prenotazione creata dopo `date_start + grace` (es. inserita a serata già avviata,
  // per un cliente presente in quel momento) non è per definizione una "mancata
  // presentazione": senza questo filtro verrebbe marcata NO_SHOW al primo refresh della
  // pagina serata, perché la deadline — ancorata all'inizio serata — è già passata.
  const deadlineMs = new Date(deadlineIso).getTime();
  const overdue = rows.filter(
    (r) => r.status === "RESERVED" && new Date(r.createdAt).getTime() < deadlineMs
  );

  const sweptIds: string[] = [];
  for (const r of overdue) {
    const res = await transitionReservationStatus(
      tenantId,
      r.id,
      "NO_SHOW",
      r.updatedAt,
      opts.actorUserId ?? null
    );
    if (!res.ok) continue;
    sweptIds.push(r.id);
    try {
      await db.insert(auditLog).values({
        id: randomUUID(),
        tenantId,
        actorUserId: opts.actorUserId ?? null,
        action: "reservation.auto_no_show",
        entityType: "table_reservation",
        entityId: r.id,
        metaJson: JSON.stringify({
          eventId: event.id,
          deadlineIso,
          graceMinutes: EVENT_RULES.noShowGraceMinutes,
          previousStatus: "RESERVED",
          trigger: "serata_page_open",
        }),
        createdAt: nowIso,
      });
    } catch {
      /* audit best-effort: una entry mancante non deve impedire il no-show */
    }
  }

  return { swept: sweptIds.length, reservationIds: sweptIds, deadlineIso };
}
