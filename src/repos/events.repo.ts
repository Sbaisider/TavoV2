import { db } from "@/db";
import { events } from "@/db/schema";
import { eq, and, sql, ne, desc } from "drizzle-orm";
import type { Event } from "@/db/schema";

export type EventStatus = Event["status"];

/** Minimal payload to insert a new event (service supplies id, status, createdAt). */
export type InsertEvent = Pick<
  Event,
  "id" | "tenantId" | "formatId" | "locationId" | "name" | "dateStart" | "dateEnd" | "status" | "visibility" | "currency" | "createdAt"
> & { publicUrlToken?: string | null };

export async function create(data: InsertEvent): Promise<void> {
  await db.insert(events).values(data);
}

export async function findById(id: string): Promise<Pick<Event, "id" | "tenantId" | "status"> | null> {
  const row = await db.query.events.findFirst({
    where: eq(events.id, id),
    columns: { id: true, tenantId: true, status: true },
  });
  return row ?? null;
}

/** List all events for a tenant (for club Serate UI). */
export async function listByTenantId(tenantId: string): Promise<Event[]> {
  const rows = await db
    .select()
    .from(events)
    .where(eq(events.tenantId, tenantId))
    .orderBy(desc(events.dateStart));
  return rows;
}

/** Get full event by id (for detail page). Returns null if not found. */
export async function getById(id: string): Promise<Event | null> {
  const row = await db.query.events.findFirst({
    where: eq(events.id, id),
  });
  return row ?? null;
}

export async function updateStatus(id: string, status: EventStatus): Promise<void> {
  await db.update(events).set({ status }).where(eq(events.id, id));
}

/** Delete an event by id. Caller must enforce status rules (draft/scheduled only). */
export async function deleteById(id: string): Promise<void> {
  await db.delete(events).where(eq(events.id, id));
}

export async function countOpenByTenantId(tenantId: string): Promise<number> {
  const result = await db
    .select({ count: sql<number>`count(*)` })
    .from(events)
    .where(and(eq(events.tenantId, tenantId), eq(events.status, "open")));
  return Number(result[0]?.count ?? 0);
}

/** Count open events for tenant excluding one event (e.g. the one we're transitioning to open). */
export async function countOpenByTenantIdExcluding(tenantId: string, excludeEventId: string): Promise<number> {
  const result = await db
    .select({ count: sql<number>`count(*)` })
    .from(events)
    .where(
      and(
        eq(events.tenantId, tenantId),
        eq(events.status, "open"),
        ne(events.id, excludeEventId)
      )
    );
  return Number(result[0]?.count ?? 0);
}

/** Return the one open event for the tenant, or null. Used by active-event resolver and live modules. */
export async function findOpenByTenantId(tenantId: string): Promise<Event | null> {
  const row = await db.query.events.findFirst({
    where: and(eq(events.tenantId, tenantId), eq(events.status, "open")),
  });
  return row ?? null;
}

/** Latest scheduled serata for tenant (by dateStart desc). Used when no open event exists. */
export async function findLatestScheduledByTenantId(tenantId: string): Promise<Event | null> {
  const row = await db.query.events.findFirst({
    where: and(eq(events.tenantId, tenantId), eq(events.status, "scheduled")),
    orderBy: desc(events.dateStart),
  });
  return row ?? null;
}

/**
 * Preferred event for read-only listing when no explicit eventId is given.
 * Priority: open event, then latest scheduled (by dateStart desc), then latest closed.
 * Used only for read-only reservation listing; never for mutations.
 */
export async function findPreferredReadableEventByTenantId(
  tenantId: string
): Promise<Event | null> {
  const open = await findOpenByTenantId(tenantId);
  if (open) return open;
  const scheduled = await db.query.events.findFirst({
    where: and(eq(events.tenantId, tenantId), eq(events.status, "scheduled")),
    orderBy: desc(events.dateStart),
  });
  if (scheduled) return scheduled;
  const closed = await db.query.events.findFirst({
    where: and(eq(events.tenantId, tenantId), eq(events.status, "closed")),
    orderBy: desc(events.dateStart),
  });
  return closed ?? null;
}

/** Return the id of one open event for the tenant (excluding excludeEventId), or null. */
export async function findOneOpenEventIdExcluding(tenantId: string, excludeEventId: string): Promise<string | null> {
  const row = await db.query.events.findFirst({
    where: and(
      eq(events.tenantId, tenantId),
      eq(events.status, "open"),
      ne(events.id, excludeEventId)
    ),
    columns: { id: true },
  });
  return row?.id ?? null;
}
