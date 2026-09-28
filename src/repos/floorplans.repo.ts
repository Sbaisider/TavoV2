import "server-only";
import { db } from "@/db";
import { floorplans } from "@/db/schema";
import { eq, asc, and } from "drizzle-orm";
import type { Floorplan } from "@/db/schema";

export type InsertFloorplan = Pick<
  Floorplan,
  | "id"
  | "tenantId"
  | "locationId"
  | "sourceTemplateId"
  | "name"
  | "version"
  | "width"
  | "height"
  | "backgroundImage"
  | "isActive"
  | "createdAt"
  | "updatedAt"
>;

export type UpdateFloorplan = Partial<
  Pick<Floorplan, "name" | "version" | "width" | "height" | "backgroundImage" | "isActive" | "updatedAt">
>;

/** List all floorplans for a tenant. Ordered by name ASC. */
export async function listByTenantId(tenantId: string): Promise<Floorplan[]> {
  return db
    .select()
    .from(floorplans)
    .where(eq(floorplans.tenantId, tenantId))
    .orderBy(asc(floorplans.name));
}

/** List floorplans for a location. */
export async function listByLocationId(locationId: string): Promise<Floorplan[]> {
  return db
    .select()
    .from(floorplans)
    .where(eq(floorplans.locationId, locationId))
    .orderBy(asc(floorplans.name));
}

/** Get floorplan by id. Returns null if not found. */
export async function getById(id: string): Promise<Floorplan | null> {
  const row = await db.query.floorplans.findFirst({
    where: eq(floorplans.id, id),
  });
  return row ?? null;
}

/** Get floorplan by id and tenant (for auth). */
export async function getByIdAndTenantId(id: string, tenantId: string): Promise<Floorplan | null> {
  const row = await db.query.floorplans.findFirst({
    where: and(eq(floorplans.id, id), eq(floorplans.tenantId, tenantId)),
  });
  return row ?? null;
}

/** Create a floorplan. */
export async function create(data: InsertFloorplan): Promise<void> {
  await db.insert(floorplans).values(data);
}

/** Update a floorplan by id. */
export async function update(id: string, data: UpdateFloorplan): Promise<void> {
  await db.update(floorplans).set(data).where(eq(floorplans.id, id));
}
