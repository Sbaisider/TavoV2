import { db } from "@/db";
import { eventTableLive } from "@/db/schema";
import { eq, and, isNotNull } from "drizzle-orm";
import type { EventTableLive } from "@/db/schema";

export type InsertEventTableLiveVenue = {
  id: string;
  tenantId: string;
  eventId: string;
  venueTableId: string;
  liveStatus: "FREE" | "RESERVED" | "ACTIVE";
  peopleCount: number;
  payersCount: number;
  paymentSummary: string | null;
  prName: string | null;
  notes: string | null;
  guestName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InsertEventTableLiveExtra = {
  id: string;
  tenantId: string;
  eventId: string;
  eventExtraTableId: string;
  liveStatus: "FREE" | "RESERVED" | "ACTIVE";
  peopleCount: number;
  payersCount: number;
  paymentSummary: string | null;
  prName: string | null;
  notes: string | null;
  guestName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UpdateEventTableLive = Partial<
  Pick<
    EventTableLive,
    | "liveStatus"
    | "peopleCount"
    | "payersCount"
    | "paymentSummary"
    | "prName"
    | "notes"
    | "guestName"
    | "updatedAt"
  >
>;

/** List all live rows for an event (venue + extra). */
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
      eq(eventTableLive.venueTableId, venueTableId),
      isNotNull(eventTableLive.venueTableId)
    ),
  });
  return row ?? null;
}

export async function getByEventAndExtraTable(
  eventId: string,
  eventExtraTableId: string
): Promise<EventTableLive | null> {
  const row = await db.query.eventTableLive.findFirst({
    where: and(
      eq(eventTableLive.eventId, eventId),
      eq(eventTableLive.eventExtraTableId, eventExtraTableId),
      isNotNull(eventTableLive.eventExtraTableId)
    ),
  });
  return row ?? null;
}

export async function getById(id: string): Promise<EventTableLive | null> {
  const row = await db.query.eventTableLive.findFirst({
    where: eq(eventTableLive.id, id),
  });
  return row ?? null;
}

/** Insert a live row (internal — prefer upsertVenueLive / upsertExtraLive). */
export async function createVenueRow(data: InsertEventTableLiveVenue): Promise<void> {
  await db.insert(eventTableLive).values({
    id: data.id,
    tenantId: data.tenantId,
    eventId: data.eventId,
    venueTableId: data.venueTableId,
    eventExtraTableId: null,
    liveStatus: data.liveStatus,
    peopleCount: data.peopleCount,
    payersCount: data.payersCount,
    paymentSummary: data.paymentSummary,
    prName: data.prName,
    notes: data.notes,
    guestName: data.guestName,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  });
}

export async function createExtraRow(data: InsertEventTableLiveExtra): Promise<void> {
  await db.insert(eventTableLive).values({
    id: data.id,
    tenantId: data.tenantId,
    eventId: data.eventId,
    venueTableId: null,
    eventExtraTableId: data.eventExtraTableId,
    liveStatus: data.liveStatus,
    peopleCount: data.peopleCount,
    payersCount: data.payersCount,
    paymentSummary: data.paymentSummary,
    prName: data.prName,
    notes: data.notes,
    guestName: data.guestName,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  });
}

export async function update(id: string, data: UpdateEventTableLive): Promise<void> {
  await db.update(eventTableLive).set(data).where(eq(eventTableLive.id, id));
}

export async function removeById(id: string): Promise<void> {
  await db.delete(eventTableLive).where(eq(eventTableLive.id, id));
}

/** Rimuove tutte le righe live legate a un tavolo sede (prima di eliminare venue_tables). */
export async function deleteAllByVenueTableForTenant(tenantId: string, venueTableId: string): Promise<void> {
  await db
    .delete(eventTableLive)
    .where(
      and(
        eq(eventTableLive.tenantId, tenantId),
        eq(eventTableLive.venueTableId, venueTableId),
        isNotNull(eventTableLive.venueTableId)
      )
    );
}

export async function upsertVenueLive(data: InsertEventTableLiveVenue): Promise<void> {
  const existing = await getByEventAndVenueTable(data.eventId, data.venueTableId);
  if (existing) {
    await update(existing.id, {
      liveStatus: data.liveStatus,
      peopleCount: data.peopleCount,
      payersCount: data.payersCount,
      paymentSummary: data.paymentSummary,
      prName: data.prName,
      notes: data.notes,
      guestName: data.guestName,
      updatedAt: data.updatedAt,
    });
    return;
  }
  await createVenueRow(data);
}

export async function upsertExtraLive(data: InsertEventTableLiveExtra): Promise<void> {
  const existing = await getByEventAndExtraTable(data.eventId, data.eventExtraTableId);
  if (existing) {
    await update(existing.id, {
      liveStatus: data.liveStatus,
      peopleCount: data.peopleCount,
      payersCount: data.payersCount,
      paymentSummary: data.paymentSummary,
      prName: data.prName,
      notes: data.notes,
      guestName: data.guestName,
      updatedAt: data.updatedAt,
    });
    return;
  }
  await createExtraRow(data);
}
