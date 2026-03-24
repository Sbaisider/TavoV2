import { db } from "@/db";
import { floorplanLayoutTables } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { FloorplanLayoutTable } from "@/db/schema";

export type InsertFloorplanLayoutTable = Pick<
  FloorplanLayoutTable,
  | "id"
  | "tenantId"
  | "floorplanLayoutId"
  | "objectId"
  | "label"
  | "zoneId"
  | "zoneName"
  | "capacity"
  | "shape"
  | "baseX"
  | "baseY"
  | "width"
  | "height"
  | "rotation"
  | "createdAt"
  | "updatedAt"
>;

/** List all derived tables for a layout. */
export async function listByLayoutId(
  floorplanLayoutId: string
): Promise<FloorplanLayoutTable[]> {
  return db
    .select()
    .from(floorplanLayoutTables)
    .where(eq(floorplanLayoutTables.floorplanLayoutId, floorplanLayoutId));
}

/** Delete all derived table rows for a layout (before re-sync). */
export async function deleteByLayoutId(floorplanLayoutId: string): Promise<void> {
  await db
    .delete(floorplanLayoutTables)
    .where(eq(floorplanLayoutTables.floorplanLayoutId, floorplanLayoutId));
}

/** Insert a batch of derived table rows. */
export async function insertMany(rows: InsertFloorplanLayoutTable[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(floorplanLayoutTables).values(rows);
}
