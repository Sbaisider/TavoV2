/**
 * Gating for `syncOperationalReservationFromVenueLive` after PATCH live-tables.
 * @see docs/adr-live-to-reservation-sync-policy.md (ADR-LIVE-RES-SYNC-001)
 */
export const LIVE_PATCH_OPERATIONAL_BODY_KEYS = [
  "liveStatus",
  "peopleCount",
  "payersCount",
  "guestName",
  "notes",
  "prName",
  "paymentSummary",
] as const;

export type LivePatchOperationalBodyKey = (typeof LIVE_PATCH_OPERATIONAL_BODY_KEYS)[number];

/**
 * Returns true if the raw JSON body of a PATCH live-tables request includes at least one
 * operational field key (presence in the object), per ADR — not inferred from Zod defaults.
 */
export function livePatchRequestBodyTriggersReservationSync(body: unknown): boolean {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return false;
  }
  const o = body as Record<string, unknown>;
  for (const k of LIVE_PATCH_OPERATIONAL_BODY_KEYS) {
    if (Object.prototype.hasOwnProperty.call(o, k)) {
      return true;
    }
  }
  return false;
}
