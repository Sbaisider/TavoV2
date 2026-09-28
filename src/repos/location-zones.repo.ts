import "server-only";
import { db } from "@/db";
import { locationZones } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import type { LocationZone, NewLocationZone } from "@/db/schema";
export async function listByLocationId(locationId: string): Promise<LocationZone[]> {
  return db
    .select()
    .from(locationZones)
    .where(eq(locationZones.locationId, locationId))
    .orderBy(asc(locationZones.sortOrder), asc(locationZones.name));
}

export async function getById(id: string): Promise<LocationZone | null> {
  const rows = await db.select().from(locationZones).where(eq(locationZones.id, id)).limit(1);
  return rows[0] ?? null;
}

/** Case-insensitive duplicate name per location (SQLite unique index is case-sensitive). */
export async function findByLocationAndNameInsensitive(
  locationId: string,
  nameTrimmed: string
): Promise<LocationZone | null> {
  const rows = await listByLocationId(locationId);
  const lower = nameTrimmed.toLowerCase();
  return rows.find((r) => r.name.trim().toLowerCase() === lower) ?? null;
}

export async function createRow(data: NewLocationZone): Promise<void> {
  await db.insert(locationZones).values(data);
}

export async function updateRow(
  id: string,
  data: Pick<NewLocationZone, "name" | "sortOrder" | "updatedAt">
): Promise<void> {
  await db.update(locationZones).set(data).where(eq(locationZones.id, id));
}

export async function deleteById(id: string): Promise<boolean> {
  const del = await db.delete(locationZones).where(eq(locationZones.id, id)).returning({ id: locationZones.id });
  return del.length > 0;
}

export async function assertZoneBelongsToTenant(
  zoneId: string,
  tenantId: string
): Promise<LocationZone | null> {
  const row = await getById(zoneId);
  if (!row || row.tenantId !== tenantId) return null;
  return row;
}
