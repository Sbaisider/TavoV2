import { db } from "@/db";
import { venueTables } from "@/db/schema";
import { eq, asc, and } from "drizzle-orm";
import type { VenueTable } from "@/db/schema";

export type InsertVenueTable = Pick<
  VenueTable,
  | "id"
  | "tenantId"
  | "floorplanId"
  | "floorplanObjectId"
  | "code"
  | "name"
  | "capacity"
  | "zone"
  | "sortOrder"
  | "isActive"
  | "createdAt"
  | "updatedAt"
>;

export type UpdateVenueTable = Partial<
  Pick<VenueTable, "floorplanObjectId" | "code" | "name" | "capacity" | "zone" | "sortOrder" | "isActive" | "updatedAt">
>;

/** List all tables for a tenant. Ordered by sortOrder, then code. */
export async function listByTenantId(tenantId: string): Promise<VenueTable[]> {
  return db
    .select()
    .from(venueTables)
    .where(eq(venueTables.tenantId, tenantId))
    .orderBy(asc(venueTables.sortOrder), asc(venueTables.code));
}

/** List tables for a floorplan. */
export async function listByFloorplanId(floorplanId: string): Promise<VenueTable[]> {
  return db
    .select()
    .from(venueTables)
    .where(eq(venueTables.floorplanId, floorplanId))
    .orderBy(asc(venueTables.sortOrder), asc(venueTables.code));
}

/** Get table by id. Returns null if not found. */
export async function getById(id: string): Promise<VenueTable | null> {
  const row = await db.query.venueTables.findFirst({
    where: eq(venueTables.id, id),
  });
  return row ?? null;
}

/** Get table by id and tenant (for auth). */
export async function getByIdAndTenantId(id: string, tenantId: string): Promise<VenueTable | null> {
  const row = await db.query.venueTables.findFirst({
    where: and(eq(venueTables.id, id), eq(venueTables.tenantId, tenantId)),
  });
  return row ?? null;
}

/** Find table by floorplan and code (for duplicate check). */
export async function findByFloorplanIdAndCode(
  floorplanId: string,
  code: string
): Promise<{ id: string } | null> {
  const row = await db.query.venueTables.findFirst({
    where: and(eq(venueTables.floorplanId, floorplanId), eq(venueTables.code, code)),
    columns: { id: true },
  });
  return row ?? null;
}

/** Create a table. */
export async function create(data: InsertVenueTable): Promise<void> {
  await db.insert(venueTables).values(data);
}

/** Update a table by id. */
export async function update(id: string, data: UpdateVenueTable): Promise<void> {
  await db.update(venueTables).set(data).where(eq(venueTables.id, id));
}
