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
