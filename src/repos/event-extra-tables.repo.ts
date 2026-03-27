import { db } from "@/db";
import { eventExtraTables } from "@/db/schema";
import { and, eq, asc } from "drizzle-orm";
import type { EventExtraTable, NewEventExtraTable } from "@/db/schema";

export async function listByEventId(eventId: string): Promise<EventExtraTable[]> {
  return db
    .select()
    .from(eventExtraTables)
    .where(eq(eventExtraTables.eventId, eventId))
    .orderBy(asc(eventExtraTables.sortOrder), asc(eventExtraTables.name));
}

export async function getById(id: string): Promise<EventExtraTable | null> {
  const row = await db.query.eventExtraTables.findFirst({
    where: eq(eventExtraTables.id, id),
  });
  return row ?? null;
}

export async function getByIdAndTenantId(id: string, tenantId: string): Promise<EventExtraTable | null> {
  const row = await db.query.eventExtraTables.findFirst({
    where: and(eq(eventExtraTables.id, id), eq(eventExtraTables.tenantId, tenantId)),
  });
  return row ?? null;
}

export async function create(data: NewEventExtraTable): Promise<void> {
  await db.insert(eventExtraTables).values(data);
}

export async function update(
  id: string,
  data: Partial<
    Pick<
      EventExtraTable,
      | "name"
      | "capacity"
      | "zone"
      | "sortOrder"
      | "mapCanvasX"
      | "mapCanvasY"
      | "mapCanvasW"
      | "mapCanvasH"
      | "mapCanvasRotation"
      | "updatedAt"
    >
  >
): Promise<void> {
  await db.update(eventExtraTables).set(data).where(eq(eventExtraTables.id, id));
}

export async function remove(id: string): Promise<void> {
  await db.delete(eventExtraTables).where(eq(eventExtraTables.id, id));
}
