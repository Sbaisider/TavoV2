/** Optimistic concurrency (Task 5.4): `expectedUpdatedAt` mismatch on PATCH reservation / live table. */

export const RESERVATION_STALE_WRITE_CODE = "RESERVATION_STALE_WRITE" as const;
export const RESERVATION_EXPECTED_UPDATED_AT_REQUIRED_CODE =
  "RESERVATION_EXPECTED_UPDATED_AT_REQUIRED" as const;

export const LIVE_TABLE_STALE_WRITE_CODE = "LIVE_TABLE_STALE_WRITE" as const;
export const LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED_CODE =
  "LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED" as const;

export type StaleWriteErrorDetails = {
  currentUpdatedAt: string;
};
