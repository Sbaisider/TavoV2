import "server-only";
import { db } from "@/db";
import { venueTables } from "@/db/schema";
import { eq, asc, and, isNull, isNotNull } from "drizzle-orm";
import type { VenueTable } from "@/db/schema";

export type InsertVenueTable = Pick<
  VenueTable,
  | "id"
  | "tenantId"
  | "locationId"
  | "floorplanId"
  | "floorplanObjectId"
  | "code"
  | "name"
  | "capacity"
  | "zone"
  | "sortOrder"
  | "isActive"
  | "createdAt"
  | "updatedAt"
> & {
  tableKind?: VenueTable["tableKind"];
  createdForEventId?: string | null;
};

export type UpdateVenueTable = Partial<
  Pick<
    VenueTable,
    | "floorplanId"
    | "floorplanObjectId"
    | "code"
    | "name"
    | "capacity"
    | "zone"
    | "sortOrder"
    | "isActive"
    | "tableKind"
    | "createdForEventId"
    | "updatedAt"
  >
>;

/** List all tables for a tenant. Ordered by sortOrder, then code. */
export async function listByTenantId(tenantId: string): Promise<VenueTable[]> {
  return db
    .select()
    .from(venueTables)
    .where(eq(venueTables.tenantId, tenantId))
    .orderBy(asc(venueTables.sortOrder), asc(venueTables.code));
}

/** Tavoli del club senza sede (location_id NULL). */
export async function listByTenantIdWhereLocationIsNull(tenantId: string): Promise<VenueTable[]> {
  return db
    .select()
    .from(venueTables)
    .where(and(eq(venueTables.tenantId, tenantId), isNull(venueTables.locationId)))
    .orderBy(asc(venueTables.sortOrder), asc(venueTables.code));
}

/** List tables for a tenant and location (operational axis). */
export async function listByTenantIdAndLocationId(
  tenantId: string,
  locationId: string
): Promise<VenueTable[]> {
  return db
    .select()
    .from(venueTables)
    .where(and(eq(venueTables.tenantId, tenantId), eq(venueTables.locationId, locationId)))
    .orderBy(asc(venueTables.sortOrder), asc(venueTables.code));
}

/** List tables for a floorplan (only rows linked to that floorplan). */
export async function listByFloorplanId(floorplanId: string): Promise<VenueTable[]> {
  return db
    .select()
    .from(venueTables)
    .where(eq(venueTables.floorplanId, floorplanId))
    .orderBy(asc(venueTables.sortOrder), asc(venueTables.code));
}

/** Tavoli creati live per una serata (`table_kind = live_event`). */
export async function listLiveEventByCreatedForEventId(
  tenantId: string,
  eventId: string
): Promise<VenueTable[]> {
  return db
    .select()
    .from(venueTables)
    .where(
      and(
        eq(venueTables.tenantId, tenantId),
        eq(venueTables.tableKind, "live_event"),
        eq(venueTables.createdForEventId, eventId)
      )
    )
    .orderBy(asc(venueTables.sortOrder), asc(venueTables.name), asc(venueTables.code));
}

/** Tutti i `live_event` del tenant con `created_for_event_id` valorizzato (per scan orphan cross-serata). */
export async function listLiveEventVenuesWithCreatedForEventByTenant(
  tenantId: string
): Promise<VenueTable[]> {
  return db
    .select()
    .from(venueTables)
    .where(
      and(
        eq(venueTables.tenantId, tenantId),
        eq(venueTables.tableKind, "live_event"),
        isNotNull(venueTables.createdForEventId)
      )
    )
    .orderBy(asc(venueTables.createdForEventId), asc(venueTables.sortOrder), asc(venueTables.code));
}

/** Get table by id. Returns null if not found. */
export async function getById(id: string): Promise<VenueTable | null> {
  const row = await db.query.venueTables.findFirst({
    where: eq(venueTables.id, id),
  });
  return row ?? null;
}

/** Get table by id and tenant (for auth). */
export async function getByIdAndTenantId(id: string, tenantId: string): Promise<VenueTable | null> {
  const row = await db.query.venueTables.findFirst({
    where: and(eq(venueTables.id, id), eq(venueTables.tenantId, tenantId)),
  });
  return row ?? null;
}

/** Uniqueness scope for list-first tavoli: same code cannot repeat per tenant+location. */
export async function findByTenantIdLocationIdAndCode(
  tenantId: string,
  locationId: string,
  code: string
): Promise<{ id: string } | null> {
  const row = await db.query.venueTables.findFirst({
    where: and(
      eq(venueTables.tenantId, tenantId),
      eq(venueTables.locationId, locationId),
      eq(venueTables.code, code)
    ),
    columns: { id: true },
  });
  return row ?? null;
}

/** Unicità codice per tavoli senza sede (stesso tenant). */
export async function findByTenantIdNullLocationAndCode(
  tenantId: string,
  code: string
): Promise<{ id: string } | null> {
  const row = await db.query.venueTables.findFirst({
    where: and(
      eq(venueTables.tenantId, tenantId),
      isNull(venueTables.locationId),
      eq(venueTables.code, code)
    ),
    columns: { id: true },
  });
  return row ?? null;
}

/** Find table by floorplan and code (editor / legacy duplicate check when floorplan is set). */
export async function findByFloorplanIdAndCode(
  floorplanId: string,
  code: string
): Promise<{ id: string } | null> {
  const row = await db.query.venueTables.findFirst({
    where: and(eq(venueTables.floorplanId, floorplanId), eq(venueTables.code, code)),
    columns: { id: true },
  });
  return row ?? null;
}

/** Create a table. */
export async function create(data: InsertVenueTable): Promise<void> {
  await db.insert(venueTables).values({
    ...data,
    tableKind: data.tableKind ?? "structural",
    createdForEventId: data.createdForEventId ?? null,
  });
}

/** Update a table by id. */
export async function update(id: string, data: UpdateVenueTable): Promise<void> {
  await db.update(venueTables).set(data).where(eq(venueTables.id, id));
}

/** Delete a table row (caller must delete dipendenze o usare transazione). */
export async function removeById(id: string): Promise<void> {
  await db.delete(venueTables).where(eq(venueTables.id, id));
}
