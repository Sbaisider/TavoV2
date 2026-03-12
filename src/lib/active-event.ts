/**
 * Active event resolver: reusable backend primitive for live modules.
 * Resolves the tenant's current open event (status = 'open').
 * One-open-per-tenant invariant is enforced by event lifecycle; this module only reads.
 */

import * as eventsRepo from "@/repos/events.repo";
import type { Event } from "@/db/schema";

/** Domain error when no active event exists (for requireActiveEventForTenant). */
export const NO_ACTIVE_EVENT_CODE = "NO_ACTIVE_EVENT" as const;

export type RequireActiveEventSuccess = { ok: true; event: Event };
export type RequireActiveEventFailure = {
  ok: false;
  code: typeof NO_ACTIVE_EVENT_CODE;
  message: string;
};

/**
 * Get the current open event for the tenant.
 * Returns null if none exists (no open event).
 */
export async function getActiveEventForTenant(tenantId: string): Promise<Event | null> {
  return eventsRepo.findOpenByTenantId(tenantId);
}

/**
 * Get the current open event for the tenant, or a structured domain failure.
 * Use when the operation requires an active event and must fail cleanly if none exists.
 */
export async function requireActiveEventForTenant(
  tenantId: string
): Promise<RequireActiveEventSuccess | RequireActiveEventFailure> {
  const event = await eventsRepo.findOpenByTenantId(tenantId);
  if (event) {
    return { ok: true, event };
  }
  return {
    ok: false,
    code: NO_ACTIVE_EVENT_CODE,
    message: "Nessun evento aperto per questo club. Apri una serata da Serate per operare sui tavoli.",
  };
}
