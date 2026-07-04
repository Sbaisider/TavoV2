/**
 * Budget tavolo (over-budget, migration 0064) — tetto MORBIDO all'invio ordine.
 *
 * Budget = somma prezzi paganti della prenotazione (`pax_prices_json`, in EUR).
 *   - totale ordine ≤ budget → invio normale, over_budget=0.
 *   - totale ordine > budget senza conferma → OVER_BUDGET (ordine resta BOZZA).
 *   - totale ordine > budget con confirmOverBudget=true → INVIATO + over_budget=1,
 *     over_budget_cents = totale − budget.
 *   - tavolo senza prezzi paganti (budget null) → nessun controllo.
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
    email: `ob-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Over-budget user",
    createdAt: now(),
  });
  return id;
}

async function seedProductZoneStock(
  tenantId: string,
  locationId: string,
  menuPriceCents: number
): Promise<{ productId: string; zoneId: string }> {
  const t = now();
  const productId = crypto.randomUUID();
  const zoneId = crypto.randomUUID();
  await db.insert(schema.products).values({
    id: productId,
    tenantId,
    name: `OB prod ${productId.slice(0, 6)}`,
    category: "bottiglie",
    defaultPriceCents: menuPriceCents,
    createdAt: t,
    updatedAt: t,
  });
  await db.insert(schema.warehouseZones).values({
    id: zoneId,
    tenantId,
    locationId,
    name: `OB bar ${zoneId.slice(0, 8)}`,
    activeForOrders: true,
    isMainWarehouse: false,
    createdAt: t,
    updatedAt: t,
  });
  await db.insert(schema.warehouseStock).values({
    id: crypto.randomUUID(),
    tenantId,
    zoneId,
    productId,
    quantity: 100,
    qtyReserved: 0,
    updatedAt: t,
  });
  await seedActiveMenuItem(tenantId, productId, menuPriceCents, true);
  return { productId, zoneId };
}

/** Prenotazione + bozza TABLE. `paxPricesEur` null → nessun budget. */
async function seedReservationDraft(
  fx: { tenantId: string; eventOpenId: string; venueTableAId: string },
  userId: string,
  paxPricesEur: number[] | null
): Promise<string> {
  const pax = paxPricesEur?.length ?? 2;
  const created = await reservationsService.createReservation(
    fx.tenantId,
    { venueTableId: fx.venueTableAId, eventId: fx.eventOpenId, guestName: "Budget", pax },
    "audit-actor-test"
  );
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error("reservation seed failed");
  if (paxPricesEur) {
    await db
      .update(schema.tableReservations)
      .set({ paxPricesJson: JSON.stringify(paxPricesEur) })
      .where(eq(schema.tableReservations.id, created.reservation.id));
  }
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

async function currentVersion(orderId: string): Promise<number> {
  const [o] = await db.select().from(schema.eventOrders).where(eq(schema.eventOrders.id, orderId));
  return o!.version;
}

async function getOrder(orderId: string) {
  const [o] = await db.select().from(schema.eventOrders).where(eq(schema.eventOrders.id, orderId));
  return o!;
}

/** Prepara un ordine con zona impostata e `qty` righe del prodotto. */
async function prepareOrder(
  fx: { tenantId: string },
  orderId: string,
  productId: string,
  zoneId: string,
  qty: number
) {
  const zoneRes = await eventOrdersService.setOrderZone({
    tenantId: fx.tenantId,
    orderId,
    zoneId,
    expectedVersion: await currentVersion(orderId),
  });
  expect(zoneRes.ok).toBe(true);
  const add = await eventOrdersService.addOrderItem({
    tenantId: fx.tenantId,
    orderId,
    productId,
    quantity: qty,
    notes: null,
    expectedVersion: await currentVersion(orderId),
  });
  expect(add.ok).toBe(true);
}

describe("event orders — budget tavolo (over-budget, tetto morbido)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("totale ≤ budget → invio normale, over_budget=0", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId, 20000); // 200€
    const orderId = await seedReservationDraft(fx, userId, [150, 150]); // budget 300€
    await prepareOrder(fx, orderId, productId, zoneId, 1); // 200€ ≤ 300€

    const sent = await eventOrdersService.sendOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: await currentVersion(orderId),
      actorUserId: userId,
    });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.overBudget).toBe(false);
    expect(sent.overBudgetCents).toBe(0);

    const order = await getOrder(orderId);
    expect(order.status).toBe("INVIATO");
    expect(order.overBudget).toBe(false);
    expect(order.overBudgetCents).toBe(0);
  });

  it("totale > budget senza conferma → OVER_BUDGET, ordine resta BOZZA", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId, 20000); // 200€
    const orderId = await seedReservationDraft(fx, userId, [150, 150]); // budget 300€
    await prepareOrder(fx, orderId, productId, zoneId, 2); // 400€ > 300€

    const sent = await eventOrdersService.sendOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: await currentVersion(orderId),
      actorUserId: userId,
    });
    expect(sent.ok).toBe(false);
    if (sent.ok) return;
    expect(sent.code).toBe("OVER_BUDGET");
    const details = sent.details as { budgetCents: number; totalCents: number; overBudgetCents: number };
    expect(details.budgetCents).toBe(30000);
    expect(details.totalCents).toBe(40000);
    expect(details.overBudgetCents).toBe(10000);

    // Ordine intatto: ancora BOZZA, flag non impostato.
    const order = await getOrder(orderId);
    expect(order.status).toBe("BOZZA");
    expect(order.overBudget).toBe(false);
  });

  it("totale > budget con conferma → INVIATO + over_budget=1 + differenza snapshot", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId, 20000); // 200€
    const orderId = await seedReservationDraft(fx, userId, [150, 150]); // budget 300€
    await prepareOrder(fx, orderId, productId, zoneId, 2); // 400€ > 300€

    const sent = await eventOrdersService.sendOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: await currentVersion(orderId),
      actorUserId: userId,
      confirmOverBudget: true,
    });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.overBudget).toBe(true);
    expect(sent.overBudgetCents).toBe(10000);

    const order = await getOrder(orderId);
    expect(order.status).toBe("INVIATO");
    expect(order.overBudget).toBe(true);
    expect(order.overBudgetCents).toBe(10000);
  });

  it("tavolo senza prezzi paganti (budget null) → nessun controllo budget", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId, 20000); // 200€
    const orderId = await seedReservationDraft(fx, userId, null); // nessun budget
    await prepareOrder(fx, orderId, productId, zoneId, 2); // 400€, ma nessun tetto

    const sent = await eventOrdersService.sendOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: await currentVersion(orderId),
      actorUserId: userId,
    });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.overBudget).toBe(false);

    const order = await getOrder(orderId);
    expect(order.status).toBe("INVIATO");
    expect(order.overBudget).toBe(false);
  });
});
