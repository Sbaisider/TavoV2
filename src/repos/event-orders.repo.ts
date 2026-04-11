import { db } from "@/db";
import { eventOrders, tableReservations, users, venueTables } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import type { EventOrder } from "@/db/schema";

export type EventOrderListRow = EventOrder & {
  creatorDisplayName: string;
  reservationGuestName: string | null;
  venueTableCode: string;
};

export async function listByTenantAndEventId(
  tenantId: string,
  eventId: string
): Promise<EventOrderListRow[]> {
  const rows = await db
    .select({
      id: eventOrders.id,
      tenantId: eventOrders.tenantId,
      eventId: eventOrders.eventId,
      reservationId: eventOrders.reservationId,
      createdByUserId: eventOrders.createdByUserId,
      sourceUi: eventOrders.sourceUi,
      status: eventOrders.status,
      createdAt: eventOrders.createdAt,
      updatedAt: eventOrders.updatedAt,
      creatorDisplayName: users.displayName,
      reservationGuestName: tableReservations.guestName,
      venueTableCode: venueTables.code,
    })
    .from(eventOrders)
    .innerJoin(users, eq(eventOrders.createdByUserId, users.id))
    .innerJoin(tableReservations, eq(eventOrders.reservationId, tableReservations.id))
    .innerJoin(venueTables, eq(tableReservations.venueTableId, venueTables.id))
    .where(and(eq(eventOrders.tenantId, tenantId), eq(eventOrders.eventId, eventId)))
    .orderBy(desc(eventOrders.createdAt));

  return rows.map((r) => ({
    id: r.id,
    tenantId: r.tenantId,
    eventId: r.eventId,
    reservationId: r.reservationId,
    createdByUserId: r.createdByUserId,
    sourceUi: r.sourceUi,
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    creatorDisplayName: r.creatorDisplayName,
    reservationGuestName: r.reservationGuestName,
    venueTableCode: r.venueTableCode,
  }));
}

export async function findBozzaByReservationId(reservationId: string): Promise<EventOrder | null> {
  const rows = await db
    .select()
    .from(eventOrders)
    .where(and(eq(eventOrders.reservationId, reservationId), eq(eventOrders.status, "BOZZA")))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertEventOrder(row: {
  id: string;
  tenantId: string;
  eventId: string;
  reservationId: string;
  createdByUserId: string;
  sourceUi: EventOrder["sourceUi"];
  createdAt: string;
  updatedAt: string;
}): Promise<void> {
  await db.insert(eventOrders).values({
    id: row.id,
    tenantId: row.tenantId,
    eventId: row.eventId,
    reservationId: row.reservationId,
    createdByUserId: row.createdByUserId,
    sourceUi: row.sourceUi,
    status: "BOZZA",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}
