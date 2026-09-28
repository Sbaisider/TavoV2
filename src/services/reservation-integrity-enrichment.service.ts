import "server-only";
/**
 * Single source for reservation integrity evaluation and enrichment (Step 5/6/6.7).
 *
 * operationalMatter must always be derived, never provided as input — only
 * `deriveReservationOperationalMatter(integrityState, row.status)` after
 * `evaluateReservationOperationalIntegrity` (via `enrichReservationsForEvent` or
 * `enrichSingleReservationForTenant` / `deriveOperationalMatterForReservationRow`).
 *
 * Step 6.7: do not treat `status` or `integrityState` alone as operational truth elsewhere in the app;
 * `operationalMatter` is the only operational synthesis. `integrityState` / `integrityIssues` stay diagnostic.
 */

import * as eventsRepo from "@/repos/events.repo";
import * as locationsRepo from "@/repos/locations.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import {
  deriveReservationOperationalMatter,
  venueTableIdHeldByOperationalReservation,
  type ReservationOperationalMatter,
} from "@/services/reservation-operational-policy";
import type { TableReservation } from "@/db/schema";

/** Stable machine-readable reasons when a reservation row is not operationally valid (Step 5A). */
export const RESERVATION_INTEGRITY_ISSUES = {
  EVENT_RECORD_MISSING: "EVENT_RECORD_MISSING",
  EVENT_LOCATION_MISSING_OR_BLANK: "EVENT_LOCATION_MISSING_OR_BLANK",
  EVENT_LOCATION_NOT_RESOLVED: "EVENT_LOCATION_NOT_RESOLVED",
  VENUE_TABLE_NOT_FOUND: "VENUE_TABLE_NOT_FOUND",
  VENUE_TABLE_LOCATION_MISMATCH: "VENUE_TABLE_LOCATION_MISMATCH",
} as const;

export type ReservationIntegrityIssue =
  (typeof RESERVATION_INTEGRITY_ISSUES)[keyof typeof RESERVATION_INTEGRITY_ISSUES];

export type ReservationIntegrityState = "VALID" | "INVALID";

export type TableReservationWithIntegrity = TableReservation & {
  integrityState: ReservationIntegrityState;
  integrityIssues: ReservationIntegrityIssue[];
  /** Step 6D: always from `deriveReservationOperationalMatter(integrityState, status)` — never set ad hoc. */
  operationalMatter: ReservationOperationalMatter;
};

export type ReservationsIntegritySummary = {
  eventLocationId: string | null;
  /** Diagnostic: rows failing integrity evaluation (under current rules equals `historicalReservationCount`). */
  validCount: number;
  invalidCount: number;
  /** Operational-audit: `operationalMatter === "HISTORICAL"` — use for “non operative per incoerenza” UX. */
  historicalReservationCount: number;
  operationalActiveReservationCount: number;
  cancelledReservationCount: number;
  venueTableIdsWithOperationalHold: string[];
};

function normalizeLocationId(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const t = String(raw).trim();
  return t === "" ? null : t;
}

/**
 * Runtime coherence: never trust stored FK strings alone — resolve event location row and table row.
 */
export function evaluateReservationOperationalIntegrity(input: {
  eventLocationId: string | null;
  eventLocationRowExists: boolean;
  venueTable: Awaited<ReturnType<typeof venueTablesRepo.getByIdAndTenantId>>;
}): { integrityState: ReservationIntegrityState; integrityIssues: ReservationIntegrityIssue[] } {
  const issues: ReservationIntegrityIssue[] = [];

  if (!input.eventLocationId) {
    issues.push(RESERVATION_INTEGRITY_ISSUES.EVENT_LOCATION_MISSING_OR_BLANK);
  } else if (!input.eventLocationRowExists) {
    issues.push(RESERVATION_INTEGRITY_ISSUES.EVENT_LOCATION_NOT_RESOLVED);
  }

  if (!input.venueTable) {
    issues.push(RESERVATION_INTEGRITY_ISSUES.VENUE_TABLE_NOT_FOUND);
  } else if (
    input.eventLocationId &&
    input.venueTable.locationId != null &&
    input.venueTable.locationId !== input.eventLocationId
  ) {
    issues.push(RESERVATION_INTEGRITY_ISSUES.VENUE_TABLE_LOCATION_MISMATCH);
  }

  return {
    integrityState: issues.length === 0 ? "VALID" : "INVALID",
    integrityIssues: issues,
  };
}

export async function enrichReservationsForEvent(
  tenantId: string,
  event: NonNullable<Awaited<ReturnType<typeof eventsRepo.getById>>>,
  rows: TableReservation[]
): Promise<{
  reservations: TableReservationWithIntegrity[];
  integritySummary: ReservationsIntegritySummary;
}> {
  const eventLocationId = normalizeLocationId(event.locationId);
  const locationRow = eventLocationId
    ? await locationsRepo.getById(eventLocationId)
    : null;
  const eventLocationRowExists = !!locationRow;

  const tableIds = [...new Set(rows.map((r) => r.venueTableId))];
  const tableMap = new Map<
    string,
    Awaited<ReturnType<typeof venueTablesRepo.getByIdAndTenantId>>
  >();
  await Promise.all(
    tableIds.map(async (id) => {
      const vt = await venueTablesRepo.getByIdAndTenantId(id, tenantId);
      tableMap.set(id, vt);
    })
  );

  let validCount = 0;
  let invalidCount = 0;
  const reservations: TableReservationWithIntegrity[] = rows.map((row) => {
    const venueTable = tableMap.get(row.venueTableId) ?? null;
    const { integrityState, integrityIssues } = evaluateReservationOperationalIntegrity({
      eventLocationId,
      eventLocationRowExists,
      venueTable,
    });
    if (integrityState === "VALID") validCount += 1;
    else invalidCount += 1;
    const operationalMatter = deriveReservationOperationalMatter(integrityState, row.status);
    return { ...row, integrityState, integrityIssues, operationalMatter };
  });

  let operationalActiveReservationCount = 0;
  let cancelledReservationCount = 0;
  let historicalReservationCount = 0;
  const holdIds = new Set<string>();
  for (const r of reservations) {
    if (r.operationalMatter === "ACTIVE") operationalActiveReservationCount += 1;
    if (r.operationalMatter === "CANCELLED") cancelledReservationCount += 1;
    if (r.operationalMatter === "HISTORICAL") historicalReservationCount += 1;
    if (venueTableIdHeldByOperationalReservation(r.operationalMatter, r.status)) {
      holdIds.add(r.venueTableId);
    }
  }
  const venueTableIdsWithOperationalHold = [...holdIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  return {
    reservations,
    integritySummary: {
      eventLocationId,
      validCount,
      invalidCount,
      historicalReservationCount,
      operationalActiveReservationCount,
      cancelledReservationCount,
      venueTableIdsWithOperationalHold,
    },
  };
}

/**
 * One reservation row through the same enrichment path as list (Step 6.7: no ad-hoc matter).
 * If the event row is missing, integrity is explicitly INVALID here and `operationalMatter` still comes only from
 * `deriveReservationOperationalMatter` (no other module may invent matter for this case).
 */
export async function enrichSingleReservationForTenant(
  tenantId: string,
  row: TableReservation
): Promise<TableReservationWithIntegrity> {
  const event = await eventsRepo.getById(row.eventId);
  if (!event || event.tenantId !== tenantId) {
    const integrityState: ReservationIntegrityState = "INVALID";
    const integrityIssues: ReservationIntegrityIssue[] = [
      RESERVATION_INTEGRITY_ISSUES.EVENT_RECORD_MISSING,
    ];
    const operationalMatter = deriveReservationOperationalMatter(integrityState, row.status);
    return { ...row, integrityState, integrityIssues, operationalMatter };
  }
  const { reservations } = await enrichReservationsForEvent(tenantId, event, [row]);
  return reservations[0]!;
}

/**
 * Derives `operationalMatter` from persisted row + current event/table resolution (same rules as list).
 * Used for live sync so matter is never passed in from callers.
 */
export async function deriveOperationalMatterForReservationRow(
  tenantId: string,
  row: TableReservation
): Promise<ReservationOperationalMatter> {
  const enriched = await enrichSingleReservationForTenant(tenantId, row);
  return enriched.operationalMatter;
}
