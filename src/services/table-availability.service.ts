/**
 * Step 6B / 6.7 — Availability: only `listReservations` (canonical enrichment) then hold logic from
 * `getVenueTableIdsWithOperationalReservationHold` (uses derived `operationalMatter` + `status` via policy helper).
 * Never classify operativity from `status` or `integrityState` alone outside that pipeline.
 */

import {
  listReservations,
  getVenueTableIdsWithOperationalReservationHold,
} from "@/services/reservations.service";

export type ReservationHoldQueryResult =
  | { ok: true; unavailableVenueTableIds: Set<string> }
  | { ok: false; code: string; message: string };

/**
 * Venue tables with at least one hold: derived `operationalMatter === ACTIVE` and `status` in RESERVED|SEATED.
 */
export async function getVenueTableIdsWithReservationHoldsForEvent(
  tenantId: string,
  eventId: string
): Promise<ReservationHoldQueryResult> {
  const listed = await listReservations(tenantId, eventId);
  if (!listed.ok) {
    return { ok: false, code: listed.code, message: listed.message };
  }
  return {
    ok: true,
    unavailableVenueTableIds: getVenueTableIdsWithOperationalReservationHold(listed.reservations),
  };
}
