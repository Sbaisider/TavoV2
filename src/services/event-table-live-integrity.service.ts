import { sqliteDb } from "@/db";

export type PurgeStaleEventTableLiveResult = {
  /** Rows removed: venue_table_id not found in venue_tables (e.g. after materialized tables deleted on unassign). */
  deletedOrphanVenueReferences: number;
  /** Rows removed: table exists but event.location_id missing or !== table.location_id. */
  deletedLocationDrift: number;
};

/**
 * Step 5B — Policy: **physical cleanup (Option A)**.
 *
 * Deletes `event_table_live` rows that are not operationally valid:
 * 1. **Orphan reference**: `venue_table_id` does not exist in `venue_tables` (FK may block parent delete;
 *    we delete child rows first when needed, or clean up after tenant-scoped table removal).
 * 2. **Location drift**: event and venue_table both exist, but
 *    `trim(event.location_id)` is empty OR `venue_table.location_id !== event.location_id`.
 *
 * Rationale: reads already filter by event location; this removes stale rows at the source so DB
 * state matches operational truth. **Idempotent** — safe to run after unassign or on demand.
 */
export function purgeStaleEventTableLiveRowsForTenant(tenantId: string): PurgeStaleEventTableLiveResult {
  const orphanResult = sqliteDb
    .prepare(
      `DELETE FROM event_table_live
       WHERE tenant_id = ?
         AND venue_table_id IS NOT NULL
         AND venue_table_id NOT IN (SELECT id FROM venue_tables)`
    )
    .run(tenantId);

  const driftResult = sqliteDb
    .prepare(
      `DELETE FROM event_table_live
       WHERE tenant_id = ?
         AND EXISTS (
           SELECT 1
           FROM events e
           INNER JOIN venue_tables vt ON vt.id = event_table_live.venue_table_id
           WHERE e.id = event_table_live.event_id
             AND (
               TRIM(COALESCE(e.location_id, '')) = ''
               OR vt.location_id != e.location_id
             )
         )`
    )
    .run(tenantId);

  return {
    deletedOrphanVenueReferences: orphanResult.changes,
    deletedLocationDrift: driftResult.changes,
  };
}
