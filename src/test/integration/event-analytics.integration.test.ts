/**
 * Analytics serata (F7 v1): KPI prenotazioni/ordini, ricavi solo da TERMINATO,
 * in-progress da INVIATO/LETTO, top prodotti e zone coerenti col consumato.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as eventOrdersService from "@/services/event-orders.service";
import * as reservationsService from "@/services/reservations.service";
import { compareClosedEvents, getEventAnalytics } from "@/services/event-analytics.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `int-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Integration user",
    createdAt: now(),
  });
  return id;
}

async function seedProductZoneStock(tenantId: string, locationId: string, priceCents: number) {
  const t = now();
  const productId = crypto.randomUUID();
  const zoneId = crypto.randomUUID();
  await db.insert(schema.products).values({
    id: productId,
    tenantId,
    name: `Rum analytics ${productId.slice(0, 6)}`,
    category: "bottiglie",
    defaultPriceCents: priceCents,
    createdAt: t,
    updatedAt: t,
  });
  await db.insert(schema.warehouseZones).values({
    id: zoneId,
    tenantId,
    locationId,
    name: `Bar analytics ${zoneId.slice(0, 8)}`,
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
    quantity: 50,
    qtyReserved: 0,
    updatedAt: t,
  });
  return { productId, zoneId };
}

describe("event analytics (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("aggrega prenotazioni, ordini, ricavi, top prodotti e zone", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId, 8000);

    // 2 prenotazioni attive (3+2 pax), 1 cancellata (4 pax).
    const r1 = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Analytics A",
      pax: 3,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const r2 = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableA2Id,
      eventId: fx.eventOpenId,
      guestName: "Analytics B",
      pax: 2,
    });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    // Cancellata: insert diretto (il service blocca i tavoli cross-location e
    // la fixture ha solo 2 tavoli sulla location della serata).
    await db.insert(schema.tableReservations).values({
      id: crypto.randomUUID(),
      tenantId: fx.tenantId,
      eventId: fx.eventOpenId,
      venueTableId: fx.venueTableAId,
      guestName: "Analytics C",
      pax: 4,
      status: "CANCELLED",
      notes: null,
      createdAt: now(),
      updatedAt: now(),
    });

    // Ordine TABLE terminato: 2 × 8000 = 16000.
    const d1 = await eventOrdersService.createOrGetDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      reservationId: r1.reservation.id,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(d1.ok).toBe(true);
    if (!d1.ok) return;
    expect(
      (
        await eventOrdersService.setOrderZone({
          tenantId: fx.tenantId,
          orderId: d1.orderId,
          zoneId,
          expectedVersion: 1,
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await eventOrdersService.addOrderItem({
          tenantId: fx.tenantId,
          orderId: d1.orderId,
          productId,
          quantity: 2,
          notes: null,
          expectedVersion: 2,
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await eventOrdersService.sendOrder({
          tenantId: fx.tenantId,
          orderId: d1.orderId,
          expectedVersion: 3,
          actorUserId: userId,
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await eventOrdersService.markOrderDone({
          tenantId: fx.tenantId,
          orderId: d1.orderId,
          expectedVersion: 4,
          actorUserId: userId,
        })
      ).ok
    ).toBe(true);

    // Ordine WALKIN inviato (in lavorazione): 1 × 8000.
    const d2 = await eventOrdersService.createWalkinDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(d2.ok).toBe(true);
    if (!d2.ok) return;
    expect(
      (
        await eventOrdersService.setOrderZone({
          tenantId: fx.tenantId,
          orderId: d2.orderId,
          zoneId,
          expectedVersion: 1,
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await eventOrdersService.addOrderItem({
          tenantId: fx.tenantId,
          orderId: d2.orderId,
          productId,
          quantity: 1,
          notes: null,
          expectedVersion: 2,
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await eventOrdersService.sendOrder({
          tenantId: fx.tenantId,
          orderId: d2.orderId,
          expectedVersion: 3,
          actorUserId: userId,
        })
      ).ok
    ).toBe(true);

    // Bozza TABLE (non conta nei ricavi).
    const d3 = await eventOrdersService.createOrGetDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      reservationId: r2.reservation.id,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(d3.ok).toBe(true);

    const a = await getEventAnalytics(fx.tenantId, fx.eventOpenId);

    expect(a.reservations).toEqual({
      total: 3,
      active: 2,
      cancelled: 1,
      paxTotal: 9,
      paxActive: 5,
    });

    expect(a.orders.total).toBe(3);
    expect(a.orders.byStatus["TERMINATO"]).toBe(1);
    expect(a.orders.byStatus["INVIATO"]).toBe(1);
    expect(a.orders.byStatus["BOZZA"]).toBe(1);
    expect(a.orders.tableCount).toBe(2);
    expect(a.orders.walkinCount).toBe(1);
    expect(a.orders.revenueCentsDone).toBe(16000);
    expect(a.orders.revenueCentsInProgress).toBe(8000);
    expect(a.orders.avgOrderCentsDone).toBe(16000);

    expect(a.topProducts.length).toBe(1);
    expect(a.topProducts[0]).toMatchObject({
      productId,
      quantity: 2,
      revenueCents: 16000,
    });

    expect(a.zones.length).toBe(1);
    expect(a.zones[0]).toMatchObject({
      zoneId,
      ordersCount: 1,
      revenueCents: 16000,
    });
  });

  it("compareClosedEvents: solo serate chiuse del tenant, più recente prima, KPI corretti", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId, 10000);

    // Serata 1 (la fixture, aperta): ordine terminato 2×10000, poi chiusa.
    const r1 = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Compare A",
      pax: 6,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const d1 = await eventOrdersService.createOrGetDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      reservationId: r1.reservation.id,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(d1.ok).toBe(true);
    if (!d1.ok) return;
    expect((await eventOrdersService.setOrderZone({ tenantId: fx.tenantId, orderId: d1.orderId, zoneId, expectedVersion: 1 })).ok).toBe(true);
    expect((await eventOrdersService.addOrderItem({ tenantId: fx.tenantId, orderId: d1.orderId, productId, quantity: 2, notes: null, expectedVersion: 2 })).ok).toBe(true);
    expect((await eventOrdersService.sendOrder({ tenantId: fx.tenantId, orderId: d1.orderId, expectedVersion: 3, actorUserId: userId })).ok).toBe(true);
    expect((await eventOrdersService.markOrderDone({ tenantId: fx.tenantId, orderId: d1.orderId, expectedVersion: 4, actorUserId: userId })).ok).toBe(true);
    await db.update(schema.events).set({ status: "closed" }).where(eq(schema.events.id, fx.eventOpenId));

    // Serata 2: chiusa, più recente, senza ordini.
    const newerId = crypto.randomUUID();
    await db.insert(schema.events).values({
      id: newerId,
      tenantId: fx.tenantId,
      formatId: null,
      locationId: fx.locationAId,
      name: "Serata più recente",
      dateStart: "2099-01-01T22:00:00.000Z",
      dateEnd: "2099-01-02T04:00:00.000Z",
      status: "closed",
      visibility: "PRIVATE",
      currency: "EUR",
      createdAt: now(),
    });

    const rows = await compareClosedEvents(fx.tenantId, 10);
    expect(rows.length).toBe(2);
    // Più recente prima.
    expect(rows[0]?.eventId).toBe(newerId);
    expect(rows[0]?.ordersDone).toBe(0);
    expect(rows[0]?.revenueCentsDone).toBe(0);
    // KPI serata con dati.
    expect(rows[1]?.eventId).toBe(fx.eventOpenId);
    expect(rows[1]?.reservationsActive).toBe(1);
    expect(rows[1]?.paxActive).toBe(6);
    expect(rows[1]?.ordersDone).toBe(1);
    expect(rows[1]?.revenueCentsDone).toBe(20000);
    expect(rows[1]?.avgOrderCentsDone).toBe(20000);
  });
});
