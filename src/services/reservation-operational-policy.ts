import "server-only";
import type { TableReservation } from "@/db/schema";

/**
 * Step 6D — Operational lifecycle (drives behavior) vs `integrityState` (diagnostic only).
 *
 * - **HISTORICAL**: `integrityState === INVALID` — row stays in DB for audit; must not affect
 *   availability, live sync, or operational counts.
 * - **CANCELLED**: structurally valid reservation that is no longer operative — business status
 *   `CANCELLED` (annullata) or `NO_SHOW` (mancata presentazione). Entrambe rilasciano il tavolo e
 *   non bloccano nulla; la distinzione no-show vs annullata resta su `status` (display/analytics).
 * - **ACTIVE**: valid + RESERVED/SEATED — the only bucket allowed to block tables or sync to live.
 */
export type ReservationOperationalMatter = "ACTIVE" | "CANCELLED" | "HISTORICAL";

/**
 * operationalMatter must always be derived, never provided as input — only call sites are
 * `enrichReservationsForEvent` and `deriveOperationalMatterForReservationRow` (both use this after integrity).
 */
export function deriveReservationOperationalMatter(
  integrityState: "VALID" | "INVALID",
  reservationStatus: TableReservation["status"]
): ReservationOperationalMatter {
  if (integrityState === "INVALID") return "HISTORICAL";
  if (reservationStatus === "CANCELLED" || reservationStatus === "NO_SHOW") return "CANCELLED";
  return "ACTIVE";
}

/** Step 6: INVALID (and anything non-ACTIVE) must not drive mutations or availability. */
export function reservationParticipatesInOperationalLogic(
  matter: ReservationOperationalMatter
): boolean {
  return matter === "ACTIVE";
}

/**
 * Step 6B / 6.7 — Table “hold” for availability: `matter` MUST come from enrichment /
 * `deriveOperationalMatterForReservationRow` only. `reservationStatus` alone is never sufficient.
 * After matter is ACTIVE, RESERVED vs SEATED refines which rows imply a hold.
 */
export function venueTableIdHeldByOperationalReservation(
  matter: ReservationOperationalMatter,
  reservationStatus: TableReservation["status"]
): boolean {
  if (!reservationParticipatesInOperationalLogic(matter)) return false;
  return reservationStatus === "RESERVED" || reservationStatus === "SEATED";
}
