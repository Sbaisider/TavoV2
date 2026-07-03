/**
 * M3 (2026-06-13): pricing ordini ancorato al menù attivo.
 *
 * `addOrderItem` snapshotta `unit_price_cents` da `menu_items.price_cents` del menù
 * attivo (NON da `products.default_price_cents`) e rifiuta prodotti fuori menù con
 * policy errore-hard:
 *   - nessun menù attivo per il tenant → NO_ACTIVE_MENU
 *   - prodotto (attivo a catalogo) non presente nel menù attivo → MENU_ITEM_NOT_FOUND
 *   - voce di menù esiste ma is_visible=0 → MENU_ITEM_NOT_FOUND
 *
 * Coerente col filtro UI del composer (mostra solo voci del menù attivo) e con
 * NO_ACTIVE_MENU della rotta warehouse-stock.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as eventOrdersService from "@/services/event-orders.service";
import * as reservationsService from "@/services/reservations.service";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  seedActiveMenuItem,
} from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `m3-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "M3 user",
    createdAt: now(),
  });
  return id;
}

/** Solo il prodotto a catalogo (addOrderItem non tocca zona/stock). */
async function seedProduct(tenantId: string, defaultPriceCents: number): Promise<string> {
  const t = now();
  const productId = crypto.randomUUID();
  await db.insert(schema.products).values({
    id: productId,
    tenantId,
    name: `M3 prod ${productId.slice(0, 6)}`,
    category: "bottiglie",
    defaultPriceCents,
    createdAt: t,
    updatedAt: t,
  });
  return productId;
}

/** Bozza TABLE pronta (version 1). */
async function seedTableDraft(
  fx: { tenantId: string; eventOpenId: string; venueTableAId: string },
  userId: string
): Promise<string> {
  const created = await reservationsService.createReservation(fx.tenantId, {
    venueTableId: fx.venueTableAId,
    eventId: fx.eventOpenId,
    guestName: "M3",
    pax: 2,
  }, "audit-actor-test");
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error("reservation seed failed");
  const draft = await eventOrdersService.createOrGetDraftOrder({
    tenantId: fx.tenantId,
    userId,
    eventId: fx.eventOpenId,
    reservationId: created.reservation.id,
    sourceUi: "CAMBUSA_ORDINI_SERATA",
  });
  expect(draft.ok).toBe(true);
  if (!draft.ok) throw new Error("draft seed failed");
  return draft.orderId;
}

describe("event orders — pricing ancorato al menù attivo (M3)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("snapshot prezzo viene da menu_items.price_cents, non da default_price_cents", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const productId = await seedProduct(fx.tenantId, 9000); // catalogo 9000
    await seedActiveMenuItem(fx.tenantId, productId, 5000); // menù 5000 (override)
    const orderId = await seedTableDraft(fx, userId);

    const add = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId,
      productId,
      quantity: 2,
      notes: null,
      expectedVersion: 1,
    });
    expect(add.ok).toBe(true);
    if (!add.ok) return;
    // 2 × 5000 (prezzo menù), NON 2 × 9000 (prezzo catalogo).
    expect(add.totalCents).toBe(10000);

    const [item] = await db
      .select()
      .from(schema.eventOrderItems)
      .where(eq(schema.eventOrderItems.orderId, orderId));
    expect(item?.unitPriceCentsSnapshot).toBe(5000);
  });

  it("nessun menù attivo → NO_ACTIVE_MENU, nessuna riga inserita", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const productId = await seedProduct(fx.tenantId, 9000); // niente menù
    const orderId = await seedTableDraft(fx, userId);

    const add = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId,
      productId,
      quantity: 1,
      notes: null,
      expectedVersion: 1,
    });
    expect(add.ok).toBe(false);
    if (!add.ok) expect(add.code).toBe("NO_ACTIVE_MENU");

    const items = await db
      .select()
      .from(schema.eventOrderItems)
      .where(eq(schema.eventOrderItems.orderId, orderId));
    expect(items.length).toBe(0);
  });

  it("prodotto a catalogo ma fuori dal menù attivo → MENU_ITEM_NOT_FOUND", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const inMenu = await seedProduct(fx.tenantId, 7000);
    const outOfMenu = await seedProduct(fx.tenantId, 7000);
    // Menù attivo contiene solo `inMenu`; `outOfMenu` resta a catalogo.
    await seedActiveMenuItem(fx.tenantId, inMenu, 7000);
    const orderId = await seedTableDraft(fx, userId);

    const add = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId,
      productId: outOfMenu,
      quantity: 1,
      notes: null,
      expectedVersion: 1,
    });
    expect(add.ok).toBe(false);
    if (!add.ok) expect(add.code).toBe("MENU_ITEM_NOT_FOUND");
  });

  it("voce di menù con is_visible=0 → MENU_ITEM_NOT_FOUND", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const productId = await seedProduct(fx.tenantId, 8000);
    await seedActiveMenuItem(fx.tenantId, productId, 8000, false); // hidden
    const orderId = await seedTableDraft(fx, userId);

    const add = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId,
      productId,
      quantity: 1,
      notes: null,
      expectedVersion: 1,
    });
    expect(add.ok).toBe(false);
    if (!add.ok) expect(add.code).toBe("MENU_ITEM_NOT_FOUND");
  });
});
