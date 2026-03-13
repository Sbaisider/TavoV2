import { db } from "@/db";
import { tableRequests } from "@/db/schema";
import { eq, and, asc } from "drizzle-orm";
import type { TableRequest } from "@/db/schema";

export type InsertTableRequest = Pick<
  TableRequest,
  | "id"
  | "tenantId"
  | "eventId"
  | "createdByUserId"
  | "guestName"
  | "peopleCount"
  | "requestedZone"
  | "prName"
  | "expectedArrival"
  | "status"
  | "notes"
  | "createdAt"
  | "updatedAt"
>;

export type UpdateTableRequest = Partial<
  Pick<
    TableRequest,
    | "status"
    | "guestName"
    | "peopleCount"
    | "requestedZone"
    | "notes"
    | "prName"
    | "expectedArrival"
    | "updatedAt"
  >
>;

/** List table requests for an event. Ordered by createdAt asc. */
export async function listByEventId(eventId: string): Promise<TableRequest[]> {
  return db
    .select()
    .from(tableRequests)
    .where(eq(tableRequests.eventId, eventId))
    .orderBy(asc(tableRequests.createdAt));
}

/**
 * List table requests for an event, optionally filtered by createdByUserId (PR scope).
 * If createdByUserId is null, returns all for the event.
 */
export async function listByEventIdAndCreatedBy(
  eventId: string,
  createdByUserId: string | null
): Promise<TableRequest[]> {
  if (createdByUserId === null) {
    return listByEventId(eventId);
  }
  return db
    .select()
    .from(tableRequests)
    .where(
      and(
        eq(tableRequests.eventId, eventId),
        eq(tableRequests.createdByUserId, createdByUserId)
      )
    )
    .orderBy(asc(tableRequests.createdAt));
}

/** Get table request by id. Returns null if not found. */
export async function getById(id: string): Promise<TableRequest | null> {
  const row = await db.query.tableRequests.findFirst({
    where: eq(tableRequests.id, id),
  });
  return row ?? null;
}

/** Get table request by id and tenant (for auth). */
export async function getByIdAndTenantId(
  id: string,
  tenantId: string
): Promise<TableRequest | null> {
  const row = await db.query.tableRequests.findFirst({
    where: and(eq(tableRequests.id, id), eq(tableRequests.tenantId, tenantId)),
  });
  return row ?? null;
}

export async function create(data: InsertTableRequest): Promise<void> {
  await db.insert(tableRequests).values(data);
}

export async function update(id: string, data: UpdateTableRequest): Promise<void> {
  await db.update(tableRequests).set(data).where(eq(tableRequests.id, id));
}

