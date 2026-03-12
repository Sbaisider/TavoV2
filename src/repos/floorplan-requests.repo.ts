import { db } from "@/db";
import { floorplanRequests } from "@/db/schema";
import { eq, desc, and } from "drizzle-orm";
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

/** List requests by tenant (club owner/manager). */
export async function listByTenantId(tenantId: string): Promise<FloorplanRequest[]> {
  return db
    .select()
    .from(floorplanRequests)
    .where(eq(floorplanRequests.tenantId, tenantId))
    .orderBy(desc(floorplanRequests.createdAt));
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
