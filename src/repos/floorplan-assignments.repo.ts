import "server-only";
import { db } from "@/db";
import { floorplanAssignments } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import type { NewFloorplanAssignment } from "@/db/schema";

export async function getByTenantAndLocation(tenantId: string, locationId: string) {
  const rows = await db
    .select()
    .from(floorplanAssignments)
    .where(
      and(
        eq(floorplanAssignments.tenantId, tenantId),
        eq(floorplanAssignments.locationId, locationId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function listByTenantId(tenantId: string) {
  return db
    .select()
    .from(floorplanAssignments)
    .where(eq(floorplanAssignments.tenantId, tenantId));
}

export async function insertRow(data: NewFloorplanAssignment) {
  await db.insert(floorplanAssignments).values(data);
}

export async function updateRow(
  id: string,
  patch: Partial<
    Pick<
      NewFloorplanAssignment,
      | "layoutId"
      | "sourceLayoutId"
      | "sourceLayoutUpdatedAt"
      | "materializedFloorplanId"
      | "isActive"
      | "updatedAt"
    >
  >
) {
  await db.update(floorplanAssignments).set(patch).where(eq(floorplanAssignments.id, id));
}

export async function countActiveByLayoutId(layoutId: string): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)` })
    .from(floorplanAssignments)
    .where(and(eq(floorplanAssignments.layoutId, layoutId), eq(floorplanAssignments.isActive, true)));
  return Number(rows[0]?.count ?? 0);
}
