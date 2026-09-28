import "server-only";
import { db } from "@/db";
import { floorplanObjects } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import type { FloorplanObject } from "@/db/schema";

export type InsertFloorplanObject = Pick<
  FloorplanObject,
  | "id"
  | "tenantId"
  | "floorplanId"
  | "type"
  | "isLocked"
  | "x"
  | "y"
  | "width"
  | "height"
  | "rotation"
  | "label"
  | "metaJson"
  | "createdAt"
  | "updatedAt"
>;

export type UpdateFloorplanObject = Partial<
  Pick<FloorplanObject, "type" | "isLocked" | "x" | "y" | "width" | "height" | "rotation" | "label" | "metaJson" | "updatedAt">
>;

/** List all objects for a floorplan. */
export async function listByFloorplanId(floorplanId: string): Promise<FloorplanObject[]> {
  return db.select().from(floorplanObjects).where(eq(floorplanObjects.floorplanId, floorplanId));
}

/** Get object by id. Returns null if not found. */
export async function getById(id: string): Promise<FloorplanObject | null> {
  const row = await db.query.floorplanObjects.findFirst({
    where: eq(floorplanObjects.id, id),
  });
  return row ?? null;
}

/** Get object by id and tenant (for auth). */
export async function getByIdAndTenantId(id: string, tenantId: string): Promise<FloorplanObject | null> {
  const row = await db.query.floorplanObjects.findFirst({
    where: and(eq(floorplanObjects.id, id), eq(floorplanObjects.tenantId, tenantId)),
  });
  return row ?? null;
}

/** Create a floorplan object. */
export async function create(data: InsertFloorplanObject): Promise<void> {
  await db.insert(floorplanObjects).values(data);
}

/** Replace all objects for a floorplan (delete existing, insert new). Caller must supply tenantId for new rows. Supports isLocked per object. */
export async function replaceAllForFloorplan(
  floorplanId: string,
  tenantId: string,
  objects: Array<{
    id: string;
    type: string;
    isLocked?: boolean;
    x: number;
    y: number;
    width: number;
    height: number;
    rotation?: number;
    label?: string | null;
    metaJson?: string | null;
  }>
): Promise<void> {
  await db.delete(floorplanObjects).where(eq(floorplanObjects.floorplanId, floorplanId));
  const now = new Date().toISOString();
  if (objects.length > 0) {
    await db.insert(floorplanObjects).values(
      objects.map((o) => ({
        id: o.id,
        tenantId,
        floorplanId,
        type: o.type,
        isLocked: o.isLocked ?? false,
        x: o.x,
        y: o.y,
        width: o.width,
        height: o.height,
        rotation: o.rotation ?? 0,
        label: o.label ?? null,
        metaJson: o.metaJson ?? null,
        createdAt: now,
        updatedAt: now,
      }))
    );
  }
}

/** Update a floorplan object by id. */
export async function update(id: string, data: UpdateFloorplanObject): Promise<void> {
  await db.update(floorplanObjects).set(data).where(eq(floorplanObjects.id, id));
}
