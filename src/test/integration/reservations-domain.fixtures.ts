/**
 * Shared seed helpers for reservations / live / location integrity integration tests.
 * All inserts use the real Drizzle `db` against the SQLite file from vitest-setup.
 */

import { db } from "@/db";
import * as schema from "@/db/schema";
import { and, eq } from "drizzle-orm";

const now = () => new Date().toISOString();

export type ReservationDomainFixture = {
  tenantId: string;
  clubSlug: string;
  locationAId: string;
  locationBId: string;
  eventOpenId: string;
  venueTableAId: string;
  /** Second table on location A (same event venue as A); B stays on B for cross-location mismatch tests. */
  venueTableA2Id: string;
  venueTableBId: string;
};

/** Tenant + locations A/B + one OPEN event on A + manual venue tables (no floorplan). */
export async function seedTenantLocationsOpenEventAndVenueTables(): Promise<ReservationDomainFixture> {
  const tenantId = crypto.randomUUID();
  const clubSlug = `int-club-${tenantId.replace(/-/g, "").slice(0, 12)}`;
  const locationAId = crypto.randomUUID();
  const locationBId = crypto.randomUUID();
  const eventOpenId = crypto.randomUUID();
  const venueTableAId = crypto.randomUUID();
  const venueTableA2Id = crypto.randomUUID();
  const venueTableBId = crypto.randomUUID();
  const t = now();

  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "Integration Test Club",
    slug: clubSlug,
    type: "club",
    status: "active",
    plan: "test",
    createdAt: t,
  });

  // TS-1.2: withTenantRoute richiede il modulo club attivo — il tenant di test
  // nasce entitled come i seed E2E, altrimenti ogni route risponde 403.
  await db.insert(schema.tenantModules).values(
    ["core", "club"].map((moduleKey) => ({
      id: crypto.randomUUID(),
      tenantId,
      moduleKey,
      status: "active" as const,
      activatedAt: t,
      source: "manual",
      createdAt: t,
      updatedAt: t,
    }))
  );

  await db.insert(schema.locations).values([
    {
      id: locationAId,
      tenantId,
      name: "Location A",
      slug: `loc-a-${tenantId.slice(0, 8)}`,
      timezone: "Europe/Rome",
      isActive: true,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: locationBId,
      tenantId,
      name: "Location B",
      slug: `loc-b-${tenantId.slice(0, 8)}`,
      timezone: "Europe/Rome",
      isActive: true,
      createdAt: t,
      updatedAt: t,
    },
  ]);

  await db.insert(schema.events).values({
    id: eventOpenId,
    tenantId,
    formatId: null,
    locationId: locationAId,
    name: "Open serata",
    dateStart: t,
    dateEnd: t,
    status: "open",
    visibility: "PRIVATE",
    currency: "EUR",
    createdAt: t,
  });

  await db.insert(schema.venueTables).values([
    {
      id: venueTableAId,
      tenantId,
      locationId: locationAId,
      floorplanId: null,
      floorplanObjectId: null,
      code: "T-A",
      name: null,
      capacity: 4,
      zone: null,
      sortOrder: 0,
      isActive: true,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: venueTableA2Id,
      tenantId,
      locationId: locationAId,
      floorplanId: null,
      floorplanObjectId: null,
      code: "T-A2",
      name: null,
      capacity: 4,
      zone: null,
      sortOrder: 1,
      isActive: true,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: venueTableBId,
      tenantId,
      locationId: locationBId,
      floorplanId: null,
      floorplanObjectId: null,
      code: "T-B",
      name: null,
      capacity: 4,
      zone: null,
      sortOrder: 0,
      isActive: true,
      createdAt: t,
      updatedAt: t,
    },
  ]);

  return {
    tenantId,
    clubSlug,
    locationAId,
    locationBId,
    eventOpenId,
    venueTableAId,
    venueTableA2Id,
    venueTableBId,
  };
}

export type MaterializedOnAFixture = ReservationDomainFixture & {
  floorplanId: string;
  floorplanObjectId: string;
  materializedVenueTableId: string;
};

/**
 * Floorplan on A with one TABLE object, admin assign (active flag only), then sync to `venue_tables` for tests.
 */
export async function seedMaterializedOperationalTableOnA(
  base: ReservationDomainFixture
): Promise<MaterializedOnAFixture> {
  const floorplanId = crypto.randomUUID();
  const floorplanObjectId = crypto.randomUUID();
  const t = now();

  await db.insert(schema.floorplans).values({
    id: floorplanId,
    tenantId: base.tenantId,
    locationId: base.locationAId,
    sourceTemplateId: null,
    name: "Layout integration",
    version: "1",
    width: 1000,
    height: 800,
    backgroundImage: null,
    isActive: false,
    createdAt: t,
    updatedAt: t,
  });

  await db.insert(schema.floorplanObjects).values({
    id: floorplanObjectId,
    tenantId: base.tenantId,
    floorplanId,
    type: "TABLE",
    isLocked: false,
    x: 10,
    y: 10,
    width: 40,
    height: 40,
    rotation: 0,
    label: "M1",
    metaJson: JSON.stringify({ code: "M1" }),
    createdAt: t,
    updatedAt: t,
  });

  await db
    .update(schema.floorplans)
    .set({ isActive: true, updatedAt: t })
    .where(eq(schema.floorplans.id, floorplanId));

  /** Mirrors production: unassign only clears `is_active` when an assignment row exists. */
  await db.insert(schema.floorplanAssignments).values({
    id: crypto.randomUUID(),
    tenantId: base.tenantId,
    locationId: base.locationAId,
    layoutId: null,
    sourceLayoutId: null,
    sourceLayoutUpdatedAt: null,
    materializedFloorplanId: floorplanId,
    isActive: true,
    updatedAt: t,
  });

  const { syncOperationalTablesFromAssignedLayout } = await import(
    "@/services/floorplan-materialization.service"
  );
  syncOperationalTablesFromAssignedLayout({
    tenantId: base.tenantId,
    locationId: base.locationAId,
    layoutId: floorplanId,
    now: t,
  });

  const vt = await db.query.venueTables.findFirst({
    where: eq(schema.venueTables.floorplanObjectId, floorplanObjectId),
  });
  if (!vt) {
    throw new Error("materialized venue table not found after assign");
  }

  return {
    ...base,
    floorplanId,
    floorplanObjectId,
    materializedVenueTableId: vt.id,
  };
}

/** Move a venue table row to another location (simulate post-write drift). */
export async function moveVenueTableToLocation(
  venueTableId: string,
  newLocationId: string
): Promise<void> {
  await db
    .update(schema.venueTables)
    .set({ locationId: newLocationId, updatedAt: now() })
    .where(eq(schema.venueTables.id, venueTableId));
}

/** Remove reservations for an event (SQLite FK: required before deleting materialized venue_tables). */
export async function deleteReservationsForEvent(eventId: string): Promise<void> {
  await db.delete(schema.tableReservations).where(eq(schema.tableReservations.eventId, eventId));
}

export async function insertClosedEventOnLocation(input: {
  tenantId: string;
  locationId: string;
}): Promise<string> {
  const eventId = crypto.randomUUID();
  const t = now();
  await db.insert(schema.events).values({
    id: eventId,
    tenantId: input.tenantId,
    formatId: null,
    locationId: input.locationId,
    name: "Closed serata",
    dateStart: t,
    dateEnd: t,
    status: "closed",
    visibility: "PRIVATE",
    currency: "EUR",
    createdAt: t,
  });
  return eventId;
}

/** Bypass services — for tests that need a specific DB row (e.g. closed event + hold). */
export async function insertRawReservation(input: {
  id?: string;
  tenantId: string;
  eventId: string;
  venueTableId: string;
  status: "RESERVED" | "SEATED" | "CANCELLED";
}): Promise<string> {
  const id = input.id ?? crypto.randomUUID();
  const t = now();
  await db.insert(schema.tableReservations).values({
    id,
    tenantId: input.tenantId,
    eventId: input.eventId,
    venueTableId: input.venueTableId,
    guestName: "raw",
    pax: 0,
    status: input.status,
    notes: null,
    createdAt: t,
    updatedAt: t,
  });
  return id;
}

export async function setReservationStatus(
  reservationId: string,
  status: "RESERVED" | "SEATED" | "CANCELLED" | "NO_SHOW"
): Promise<void> {
  await db
    .update(schema.tableReservations)
    .set({ status, updatedAt: now() })
    .where(eq(schema.tableReservations.id, reservationId));
}

export async function deleteReservationById(id: string): Promise<void> {
  await db.delete(schema.tableReservations).where(eq(schema.tableReservations.id, id));
}

/**
 * M1 (2026-06-13): `addOrderItem` snapshotta il prezzo da `menu_items.price_cents`
 * del menù attivo (non più `products.default_price_cents`) e rifiuta prodotti fuori
 * menù (`NO_ACTIVE_MENU` / `MENU_ITEM_NOT_FOUND`). I test che aggiungono righe devono
 * quindi avere un menù attivo con la voce del prodotto.
 *
 * Idempotente sul menù attivo del tenant (find-or-create): più prodotti finiscono
 * nello stesso menù, rispettando il vincolo "1 solo menù attivo per tenant".
 * Passa `priceCents = product.defaultPriceCents` per mantenere invariati i totali attesi.
 */
export async function seedActiveMenuItem(
  tenantId: string,
  productId: string,
  priceCents: number,
  isVisible = true
): Promise<{ menuId: string; menuItemId: string }> {
  const t = now();
  const existing = await db
    .select({ id: schema.menus.id })
    .from(schema.menus)
    .where(and(eq(schema.menus.tenantId, tenantId), eq(schema.menus.isActive, true)))
    .limit(1);
  let menuId = existing[0]?.id;
  if (!menuId) {
    menuId = crypto.randomUUID();
    await db.insert(schema.menus).values({
      id: menuId,
      tenantId,
      name: "Menù integration",
      isActive: true,
      sortOrder: 0,
      createdAt: t,
      updatedAt: t,
    });
  }
  const menuItemId = crypto.randomUUID();
  await db.insert(schema.menuItems).values({
    id: menuItemId,
    tenantId,
    menuId,
    productId,
    priceCents,
    sortOrder: 0,
    isVisible,
    createdAt: t,
    updatedAt: t,
  });
  return { menuId, menuItemId };
}
