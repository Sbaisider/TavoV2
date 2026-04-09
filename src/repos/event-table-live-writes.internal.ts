/**
 * INTERNAL — sole mutazioni su `event_table_live` (Drizzle).
 *
 * Boundary: importare SOLO da `src/services/live-table.service.ts`.
 * ESLint: `no-restricted-imports` blocca altri import (vedi `eslint.config.mjs`).
 * Letture: `event-table-live.repo.ts`.
 */

import { db } from "@/db";
import { eventTableLive } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import type { EventTableLive } from "@/db/schema";
import { getByEventAndVenueTable } from "./event-table-live.repo";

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
  mapCanvasX?: number | null;
  mapCanvasY?: number | null;
  mapCanvasW?: number | null;
  mapCanvasH?: number | null;
  mapCanvasRotation?: number | null;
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
    | "mapCanvasX"
    | "mapCanvasY"
    | "mapCanvasW"
    | "mapCanvasH"
    | "mapCanvasRotation"
    | "updatedAt"
  >
>;

export async function createVenueRow(data: InsertEventTableLiveVenue): Promise<void> {
  await db.insert(eventTableLive).values({
    id: data.id,
    tenantId: data.tenantId,
    eventId: data.eventId,
    venueTableId: data.venueTableId,
    liveStatus: data.liveStatus,
    peopleCount: data.peopleCount,
    payersCount: data.payersCount,
    paymentSummary: data.paymentSummary,
    prName: data.prName,
    notes: data.notes,
    guestName: data.guestName,
    mapCanvasX: data.mapCanvasX ?? null,
    mapCanvasY: data.mapCanvasY ?? null,
    mapCanvasW: data.mapCanvasW ?? null,
    mapCanvasH: data.mapCanvasH ?? null,
    mapCanvasRotation: data.mapCanvasRotation ?? 0,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  });
}

export async function update(id: string, data: UpdateEventTableLive): Promise<void> {
  await db.update(eventTableLive).set(data).where(eq(eventTableLive.id, id));
}

/** Uso riservato a estensioni future nel service canonico; nessun caller attuale. */
export async function removeById(id: string): Promise<void> {
  await db.delete(eventTableLive).where(eq(eventTableLive.id, id));
}

export async function deleteAllByVenueTableForTenant(tenantId: string, venueTableId: string): Promise<void> {
  await db
    .delete(eventTableLive)
    .where(and(eq(eventTableLive.tenantId, tenantId), eq(eventTableLive.venueTableId, venueTableId)));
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
      ...(data.mapCanvasX !== undefined ? { mapCanvasX: data.mapCanvasX } : {}),
      ...(data.mapCanvasY !== undefined ? { mapCanvasY: data.mapCanvasY } : {}),
      ...(data.mapCanvasW !== undefined ? { mapCanvasW: data.mapCanvasW } : {}),
      ...(data.mapCanvasH !== undefined ? { mapCanvasH: data.mapCanvasH } : {}),
      ...(data.mapCanvasRotation !== undefined ? { mapCanvasRotation: data.mapCanvasRotation } : {}),
      updatedAt: data.updatedAt,
    });
    return;
  }
  await createVenueRow(data);
}
