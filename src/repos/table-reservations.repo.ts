import "server-only";
import { db } from "@/db";
import { events, tableReservations } from "@/db/schema";
import { eq, and, asc, count, inArray, ne } from "drizzle-orm";
import type { TableReservation } from "@/db/schema";

export type InsertTableReservation = Pick<
  TableReservation,
  | "id"
  | "tenantId"
  | "eventId"
  | "venueTableId"
  | "guestName"
  | "pax"
  | "status"
  | "notes"
  | "prName"
  | "zone"
  | "paxPaymentJson"
  | "paxPricesJson"
  | "paxPaidJson"
  | "createdAt"
  | "updatedAt"
>;

/**
 * Conteggio per UI Tavoli e guard `DELETE /api/tables/:id`:
 * prenotazioni non `CANCELLED` solo su serate `open` o `scheduled`.
 * Prenotazioni legate a serate `closed` / `cancelled` / `draft` non contano (niente blocco/elenco “attive” in Tavoli).
 */
export async function countByVenueTableIds(venueTableIds: string[]): Promise<Map<string, number>> {
  if (venueTableIds.length === 0) return new Map();
  const rows = await db
    .select({
      vid: tableReservations.venueTableId,
      n: count(),
    })
    .from(tableReservations)
    .innerJoin(events, eq(tableReservations.eventId, events.id))
    .where(
      and(
        inArray(tableReservations.venueTableId, venueTableIds),
        ne(tableReservations.status, "CANCELLED"),
        inArray(events.status, ["open", "scheduled"])
      )
    )
    .groupBy(tableReservations.venueTableId);
  return new Map(rows.map((r) => [r.vid, Number(r.n)]));
}

/** List reservations for an event. Ordered by createdAt asc. */
export async function listByEventId(eventId: string): Promise<TableReservation[]> {
  return db
    .select()
    .from(tableReservations)
    .where(eq(tableReservations.eventId, eventId))
    .orderBy(asc(tableReservations.createdAt));
}

/** Step 7: rows for (tenant, event, venue table) — narrow fetch before canonical enrichment. */
export async function listByTenantEventAndVenueTable(
  tenantId: string,
  eventId: string,
  venueTableId: string
): Promise<TableReservation[]> {
  return db
    .select()
    .from(tableReservations)
    .where(
      and(
        eq(tableReservations.tenantId, tenantId),
        eq(tableReservations.eventId, eventId),
        eq(tableReservations.venueTableId, venueTableId)
      )
    )
    .orderBy(asc(tableReservations.createdAt));
}

/** Get reservation by id. Returns null if not found. */
export async function getById(id: string): Promise<TableReservation | null> {
  const row = await db.query.tableReservations.findFirst({
    where: eq(tableReservations.id, id),
  });
  return row ?? null;
}

/** Get reservation by id and tenant (for auth). */
export async function getByIdAndTenantId(
  id: string,
  tenantId: string
): Promise<TableReservation | null> {
  const row = await db.query.tableReservations.findFirst({
    where: and(
      eq(tableReservations.id, id),
      eq(tableReservations.tenantId, tenantId)
    ),
  });
  return row ?? null;
}

/** Create a reservation. */
export async function create(data: InsertTableReservation): Promise<void> {
  await db.insert(tableReservations).values(data);
}

/** Delete reservation by id (rollback / admin only; caller enforces auth). */
export async function deleteById(id: string): Promise<void> {
  await db.delete(tableReservations).where(eq(tableReservations.id, id));
}

/** Rimuove tutte le prenotazioni legate a un tavolo (es. solo CANCELLED prima di eliminare venue_tables). */
export async function deleteAllByVenueTableId(venueTableId: string): Promise<void> {
  await db.delete(tableReservations).where(eq(tableReservations.venueTableId, venueTableId));
}

/** Step 8: persist business status for a tenant-scoped row. */
export async function updateStatusForTenant(
  id: string,
  tenantId: string,
  status: TableReservation["status"],
  updatedAt: string
): Promise<void> {
  await db
    .update(tableReservations)
    .set({ status, updatedAt })
    .where(and(eq(tableReservations.id, id), eq(tableReservations.tenantId, tenantId)));
}

/** Optimistic guard: update status only if `updated_at` still matches (Task 5.4). */
export async function updateStatusForTenantIfExpectedUpdatedAt(
  id: string,
  tenantId: string,
  expectedUpdatedAt: string,
  status: TableReservation["status"],
  newUpdatedAt: string
): Promise<boolean> {
  const updated = await db
    .update(tableReservations)
    .set({ status, updatedAt: newUpdatedAt })
    .where(
      and(
        eq(tableReservations.id, id),
        eq(tableReservations.tenantId, tenantId),
        eq(tableReservations.updatedAt, expectedUpdatedAt)
      )
    )
    .returning({ id: tableReservations.id });
  return updated.length > 0;
}

/** Aggiorna i campi operativi/audit (stesso evento; `venueTableId` può cambiare con riconciliazione live). */
export async function updateDetailsForTenant(
  id: string,
  tenantId: string,
  values: {
    venueTableId: string;
    guestName: string | null;
    pax: number;
    notes: string | null;
    prName: string | null;
    zone: string | null;
    paxPaymentJson: string | null;
    paxPricesJson: string | null;
    paxPaidJson: string | null;
    updatedAt: string;
  }
): Promise<boolean> {
  const updated = await db
    .update(tableReservations)
    .set(values)
    .where(and(eq(tableReservations.id, id), eq(tableReservations.tenantId, tenantId)))
    .returning({ id: tableReservations.id });
  return updated.length > 0;
}

/** Optimistic guard: update details only if `updated_at` still matches (Task 5.4). */
export async function updateDetailsForTenantIfExpectedUpdatedAt(
  id: string,
  tenantId: string,
  expectedUpdatedAt: string,
  values: {
    venueTableId: string;
    guestName: string | null;
    pax: number;
    notes: string | null;
    prName: string | null;
    zone: string | null;
    paxPaymentJson: string | null;
    paxPricesJson: string | null;
    paxPaidJson: string | null;
    updatedAt: string;
  }
): Promise<boolean> {
  const updated = await db
    .update(tableReservations)
    .set(values)
    .where(
      and(
        eq(tableReservations.id, id),
        eq(tableReservations.tenantId, tenantId),
        eq(tableReservations.updatedAt, expectedUpdatedAt)
      )
    )
    .returning({ id: tableReservations.id });
  return updated.length > 0;
}

export async function deleteByIdAndTenantId(id: string, tenantId: string): Promise<boolean> {
  const deleted = await db
    .delete(tableReservations)
    .where(and(eq(tableReservations.id, id), eq(tableReservations.tenantId, tenantId)))
    .returning({ id: tableReservations.id });
  return deleted.length > 0;
}
