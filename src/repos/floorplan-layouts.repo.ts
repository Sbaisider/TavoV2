import { db } from "@/db";
import { floorplanLayouts } from "@/db/schema";
import { eq, asc, and, desc } from "drizzle-orm";
import type { FloorplanLayout } from "@/db/schema";

export type InsertFloorplanLayout = Pick<
  FloorplanLayout,
  | "id"
  | "tenantId"
  | "version"
  | "status"
  | "name"
  | "layoutJson"
  | "sourceRequestId"
  | "createdByUserId"
  | "publishedAt"
  | "archivedAt"
  | "createdAt"
  | "updatedAt"
>;

export type UpdateFloorplanLayout = Partial<
  Pick<
    FloorplanLayout,
    | "status"
    | "name"
    | "layoutJson"
    | "publishedAt"
    | "archivedAt"
    | "updatedAt"
  >
>;

/** List all layouts for a tenant (any status). Newest version first. */
export async function listByTenantId(tenantId: string): Promise<FloorplanLayout[]> {
  return db
    .select()
    .from(floorplanLayouts)
    .where(eq(floorplanLayouts.tenantId, tenantId))
    .orderBy(desc(floorplanLayouts.version));
}

/** Get layout by id. */
export async function getById(id: string): Promise<FloorplanLayout | null> {
  const row = await db.query.floorplanLayouts.findFirst({
    where: eq(floorplanLayouts.id, id),
  });
  return row ?? null;
}

/** Get layout by id and tenant. */
export async function getByIdAndTenantId(
  id: string,
  tenantId: string
): Promise<FloorplanLayout | null> {
  const row = await db.query.floorplanLayouts.findFirst({
    where: and(eq(floorplanLayouts.id, id), eq(floorplanLayouts.tenantId, tenantId)),
  });
  return row ?? null;
}

/** Get the single published layout for a tenant, if any. */
export async function getPublishedByTenantId(tenantId: string): Promise<FloorplanLayout | null> {
  const row = await db.query.floorplanLayouts.findFirst({
    where: and(
      eq(floorplanLayouts.tenantId, tenantId),
      eq(floorplanLayouts.status, "published")
    ),
  });
  return row ?? null;
}

/** Get max version number for a tenant (for next version). */
export async function getMaxVersionByTenantId(tenantId: string): Promise<number> {
  const rows = await db
    .select({ version: floorplanLayouts.version })
    .from(floorplanLayouts)
    .where(eq(floorplanLayouts.tenantId, tenantId))
    .orderBy(desc(floorplanLayouts.version))
    .limit(1);
  return rows[0]?.version ?? 0;
}

/** Create a layout. */
export async function create(data: InsertFloorplanLayout): Promise<void> {
  await db.insert(floorplanLayouts).values(data);
}

/** Update a layout by id. */
export async function update(id: string, data: UpdateFloorplanLayout): Promise<void> {
  await db.update(floorplanLayouts).set(data).where(eq(floorplanLayouts.id, id));
}
