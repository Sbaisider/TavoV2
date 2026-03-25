import { db } from "@/db";
import { tableReservations } from "@/db/schema";
import { eq, and, asc } from "drizzle-orm";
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
  | "createdAt"
  | "updatedAt"
>;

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
