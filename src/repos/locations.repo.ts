import "server-only";
import { db } from "@/db";
import { locations } from "@/db/schema";
import { eq, asc, and } from "drizzle-orm";
import type { Location } from "@/db/schema";

export type InsertLocation = Pick<
  Location,
  "id" | "tenantId" | "name" | "slug" | "kind" | "timezone" | "address" | "settingsJson" | "isActive" | "createdAt" | "updatedAt"
>;

export type UpdateLocation = Partial<
  Pick<Location, "name" | "slug" | "kind" | "timezone" | "address" | "settingsJson" | "isActive" | "updatedAt">
>;

/** List all locations for a tenant. Ordered by name ASC. */
export async function listByTenantId(tenantId: string): Promise<Location[]> {
  return db
    .select()
    .from(locations)
    .where(eq(locations.tenantId, tenantId))
    .orderBy(asc(locations.name));
}

/** Get location by id. Returns null if not found. */
export async function getById(id: string): Promise<Location | null> {
  const row = await db.query.locations.findFirst({
    where: eq(locations.id, id),
  });
  return row ?? null;
}

/** Find location by tenant and name (for duplicate check). Returns null if not found. */
export async function findByNameAndTenantId(tenantId: string, name: string): Promise<{ id: string } | null> {
  const row = await db.query.locations.findFirst({
    where: and(eq(locations.tenantId, tenantId), eq(locations.name, name)),
    columns: { id: true },
  });
  return row ?? null;
}

/** Find location by tenant and slug (for duplicate slug check). */
export async function findBySlugAndTenantId(tenantId: string, slug: string): Promise<{ id: string } | null> {
  const row = await db.query.locations.findFirst({
    where: and(eq(locations.tenantId, tenantId), eq(locations.slug, slug)),
    columns: { id: true },
  });
  return row ?? null;
}

/** Create a location (tenant-scoped). */
export async function create(data: InsertLocation): Promise<void> {
  await db.insert(locations).values(data);
}

/** Update a location by id. */
export async function update(id: string, data: UpdateLocation): Promise<void> {
  await db.update(locations).set(data).where(eq(locations.id, id));
}
