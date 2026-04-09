/**
 * Read-only API for `event_table_live`.
 *
 * Tutte le mutazioni (insert/update/delete/upsert) vivono in
 * `event-table-live-writes.internal.ts` e sono invocabili solo da
 * `live-table.service.ts` (enforcement: ESLint `no-restricted-imports` sul file `.internal`).
 */

import { db } from "@/db";
import { eventTableLive } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import type { EventTableLive } from "@/db/schema";

/** List all live rows for an event. */
export async function listByEventId(eventId: string): Promise<EventTableLive[]> {
  return db
    .select()
    .from(eventTableLive)
    .where(eq(eventTableLive.eventId, eventId));
}

/** Get one live row by event and venue table. */
export async function getByEventAndVenueTable(
  eventId: string,
  venueTableId: string
): Promise<EventTableLive | null> {
  const row = await db.query.eventTableLive.findFirst({
    where: and(eq(eventTableLive.eventId, eventId), eq(eventTableLive.venueTableId, venueTableId)),
  });
  return row ?? null;
}

export async function getById(id: string): Promise<EventTableLive | null> {
  const row = await db.query.eventTableLive.findFirst({
    where: eq(eventTableLive.id, id),
  });
  return row ?? null;
}
