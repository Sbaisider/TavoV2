import type { TableReservation } from "@/db/schema";

/**
 * Step 8 — Explicit reservation business state machine (DB enum is source of truth).
 * Status values: RESERVED, SEATED, CANCELLED (see `table_reservations.status`).
 */

export const RESERVATION_BUSINESS_STATUSES = ["RESERVED", "SEATED", "CANCELLED"] as const;
export type ReservationBusinessStatus = (typeof RESERVATION_BUSINESS_STATUSES)[number];

export const RESERVATION_STATUS_TRANSITION_INVALID_CODE =
  "RESERVATION_STATUS_TRANSITION_INVALID" as const;

/** Row is not eligible for operational mutations (e.g. integrity INVALID → HISTORICAL matter). */
export const RESERVATION_NOT_OPERABLE_CODE = "RESERVATION_NOT_OPERABLE" as const;

/**
 * Allowed directed transitions (no self-transitions).
 *
 * Policy summary:
 * - **Hold table** (with ACTIVE operational matter): `RESERVED` and `SEATED` — see
 *   `venueTableIdHeldByOperationalReservation` in `reservation-operational-policy`.
 * - **Release hold**: any transition to `CANCELLED`.
 * - **Illegal**: leaving `CANCELLED`; any transition not listed here.
 */
const ALLOWED_TRANSITIONS: Record<
  ReservationBusinessStatus,
  readonly ReservationBusinessStatus[]
> = {
  RESERVED: ["SEATED", "CANCELLED"],
  SEATED: ["CANCELLED"],
  CANCELLED: [],
};

export function isReservationStatusTransitionAllowed(
  from: TableReservation["status"],
  to: TableReservation["status"]
): boolean {
  if (from === to) return false;
  const next = ALLOWED_TRANSITIONS[from as ReservationBusinessStatus];
  return next ? next.includes(to as ReservationBusinessStatus) : false;
}
