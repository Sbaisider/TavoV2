import "server-only";
import { db } from "@/db";
import { warehouseZones } from "@/db/schema";
import { eq, and, asc, sql } from "drizzle-orm";
import type { WarehouseZone } from "@/db/schema";

export type InsertWarehouseZone = Pick<
  WarehouseZone,
  | "id"
  | "tenantId"
  | "locationId"
  | "name"
  | "activeForOrders"
  | "isMainWarehouse"
  | "sortOrder"
  | "createdAt"
  | "updatedAt"
>;

export type WarehouseZonePatch = Partial<
  Pick<WarehouseZone, "name" | "activeForOrders" | "sortOrder">
>;

/**
 * Lista zone del tenant. Per default esclude il magazzino centrale
 * (vedi `findMainWarehouse` per quello). Ordina per sort_order ASC, poi name ASC.
 */
export async function listByTenantId(
  tenantId: string,
  opts: { includeMainWarehouse?: boolean; locationId?: string } = {}
): Promise<WarehouseZone[]> {
  const conditions = [eq(warehouseZones.tenantId, tenantId)];
  if (opts.locationId) conditions.push(eq(warehouseZones.locationId, opts.locationId));
  if (!opts.includeMainWarehouse) {
    conditions.push(eq(warehouseZones.isMainWarehouse, false));
  }
  return db
    .select()
    .from(warehouseZones)
    .where(and(...conditions))
    .orderBy(asc(warehouseZones.sortOrder), asc(warehouseZones.name));
}

export async function getByIdAndTenant(id: string, tenantId: string): Promise<WarehouseZone | null> {
  const row = await db.query.warehouseZones.findFirst({
    where: and(eq(warehouseZones.id, id), eq(warehouseZones.tenantId, tenantId)),
  });
  return row ?? null;
}

/** Trova il magazzino centrale del tenant (zona con is_main_warehouse=1). Null se non esiste ancora. */
export async function findMainWarehouse(tenantId: string): Promise<WarehouseZone | null> {
  const row = await db.query.warehouseZones.findFirst({
    where: and(eq(warehouseZones.tenantId, tenantId), eq(warehouseZones.isMainWarehouse, true)),
  });
  return row ?? null;
}

/** Duplicate check case-insensitive su (tenant, location, name). Esclude id se passato. */
export async function findByNameInLocation(
  tenantId: string,
  locationId: string,
  name: string,
  excludeId?: string
): Promise<{ id: string } | null> {
  const row = await db.query.warehouseZones.findFirst({
    where: and(
      eq(warehouseZones.tenantId, tenantId),
      eq(warehouseZones.locationId, locationId),
      sql`lower(${warehouseZones.name}) = lower(${name})`
    ),
    columns: { id: true },
  });
  if (!row) return null;
  if (excludeId && row.id === excludeId) return null;
  return row;
}

export async function insertZone(data: InsertWarehouseZone): Promise<void> {
  await db.insert(warehouseZones).values(data);
}

export async function updateZone(
  id: string,
  tenantId: string,
  patch: WarehouseZonePatch,
  updatedAt: string
): Promise<void> {
  const set: Record<string, unknown> = { updatedAt };
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.activeForOrders !== undefined) set.activeForOrders = patch.activeForOrders;
  if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder;
  await db
    .update(warehouseZones)
    .set(set)
    .where(and(eq(warehouseZones.id, id), eq(warehouseZones.tenantId, tenantId)));
}

/** Hard delete della zona. Il service deve verificare che non contenga stock prima di chiamare. */
export async function deleteZone(id: string, tenantId: string): Promise<void> {
  await db
    .delete(warehouseZones)
    .where(and(eq(warehouseZones.id, id), eq(warehouseZones.tenantId, tenantId)));
}
