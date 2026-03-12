import { db } from "@/db";
import { eventTableLive } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import type { EventTableLive } from "@/db/schema";

export type InsertEventTableLive = Pick<
  EventTableLive,
  | "id"
  | "tenantId"
  | "eventId"
  | "venueTableId"
  | "liveStatus"
  | "peopleCount"
  | "payersCount"
  | "paymentSummary"
  | "prName"
  | "notes"
  | "createdAt"
  | "updatedAt"
>;

export type UpdateEventTableLive = Partial<
  Pick<
    EventTableLive,
    | "liveStatus"
    | "peopleCount"
    | "payersCount"
    | "paymentSummary"
    | "prName"
    | "notes"
    | "updatedAt"
  >
>;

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
    where: and(
      eq(eventTableLive.eventId, eventId),
      eq(eventTableLive.venueTableId, venueTableId)
    ),
  });
  return row ?? null;
}

/** Insert a live row. */
export async function create(data: InsertEventTableLive): Promise<void> {
  await db.insert(eventTableLive).values(data);
}

/** Update a live row by id. */
export async function update(id: string, data: UpdateEventTableLive): Promise<void> {
  await db.update(eventTableLive).set(data).where(eq(eventTableLive.id, id));
}

/** Upsert: insert or update by (eventId, venueTableId). Uses ON CONFLICT for SQLite. */
export async function upsert(data: InsertEventTableLive): Promise<void> {
  await db
    .insert(eventTableLive)
    .values(data)
    .onConflictDoUpdate({
      target: [eventTableLive.eventId, eventTableLive.venueTableId],
      set: {
        liveStatus: data.liveStatus,
        peopleCount: data.peopleCount,
        payersCount: data.payersCount,
        paymentSummary: data.paymentSummary,
        prName: data.prName,
        notes: data.notes,
        updatedAt: data.updatedAt,
      },
    });
}
