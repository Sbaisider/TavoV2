import "server-only";
import { db } from "@/db";
import { floorplanRequests, tenants } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import type { FloorplanRequest } from "@/db/schema";

export type InsertFloorplanRequest = Pick<
  FloorplanRequest,
  | "id"
  | "tenantId"
  | "requestedByUserId"
  | "locationId"
  | "noteFromUser"
  | "status"
  | "createdAt"
>;

export type UpdateFloorplanRequest = Partial<
  Pick<
    FloorplanRequest,
    "status" | "reviewedAt" | "reviewedByUserId" | "noteFromAdmin" | "assignedTemplateId" | "createdFloorplanId"
  >
>;

/** List all requests (platform-admin). Newest first. */
export async function listAll(): Promise<FloorplanRequest[]> {
  return db.select().from(floorplanRequests).orderBy(desc(floorplanRequests.createdAt));
}

/** List all requests with tenant display name (platform-admin). Newest first. */
export async function listAllForAdmin(): Promise<Array<FloorplanRequest & { tenantName: string | null }>> {
  return db
    .select({
      id: floorplanRequests.id,
      tenantId: floorplanRequests.tenantId,
      requestedByUserId: floorplanRequests.requestedByUserId,
      locationId: floorplanRequests.locationId,
      noteFromUser: floorplanRequests.noteFromUser,
      status: floorplanRequests.status,
      reviewedAt: floorplanRequests.reviewedAt,
      reviewedByUserId: floorplanRequests.reviewedByUserId,
      noteFromAdmin: floorplanRequests.noteFromAdmin,
      assignedTemplateId: floorplanRequests.assignedTemplateId,
      createdFloorplanId: floorplanRequests.createdFloorplanId,
      createdAt: floorplanRequests.createdAt,
      tenantName: tenants.name,
    })
    .from(floorplanRequests)
    .leftJoin(tenants, eq(floorplanRequests.tenantId, tenants.id))
    .orderBy(desc(floorplanRequests.createdAt));
}

/** List requests by tenant (club owner/manager). */
export async function listByTenantId(tenantId: string): Promise<FloorplanRequest[]> {
  return db
    .select()
    .from(floorplanRequests)
    .where(eq(floorplanRequests.tenantId, tenantId))
    .orderBy(desc(floorplanRequests.createdAt));
}

/** Single latest row by createdAt (DESC); authoritative for “current” club request. */
export async function findLatestByTenantId(tenantId: string): Promise<FloorplanRequest | null> {
  const rows = await db
    .select()
    .from(floorplanRequests)
    .where(eq(floorplanRequests.tenantId, tenantId))
    .orderBy(desc(floorplanRequests.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

/** Get request by id. */
export async function getById(id: string): Promise<FloorplanRequest | null> {
  const row = await db.query.floorplanRequests.findFirst({
    where: eq(floorplanRequests.id, id),
  });
  return row ?? null;
}

export async function create(data: InsertFloorplanRequest): Promise<void> {
  await db.insert(floorplanRequests).values(data);
}

export async function update(id: string, data: UpdateFloorplanRequest): Promise<void> {
  await db.update(floorplanRequests).set(data).where(eq(floorplanRequests.id, id));
}
