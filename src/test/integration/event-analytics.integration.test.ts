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
import {
  compareClosedEvents,
  getEventAnalytics,
  getEventConsumptionStats,
  getEventLiveSnapshot,
  getEventOrdersStats,
  getEventPrPerformance,
  getEventTablePerformance,
  getRangeAnalytics,
} from "@/services/event-analytics.service";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  seedActiveMenuItem,
} from "./reservations-domain.fixtures";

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
  await seedActiveMenuItem(tenantId, productId, priceCents);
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
    }, "audit-actor-test");
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const r2 = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableA2Id,
      eventId: fx.eventOpenId,
      guestName: "Analytics B",
      pax: 2,
    }, "audit-actor-test");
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
      noShow: 0,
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
    }, "audit-actor-test");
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

// --- AN1..AN6: viste avanzate (sezione H, 2026-06-15) ---

async function insertRawOrder(input: {
  tenantId: string;
  eventId: string;
  userId: string;
  status: "BOZZA" | "INVIATO" | "LETTO" | "TERMINATO" | "ANNULLATO";
  totalCents?: number;
  reservationId?: string | null;
  orderType?: "TABLE" | "WALKIN";
  zoneId?: string | null;
  createdAt?: string;
  statusChangedAt?: string | null;
}): Promise<string> {
  const id = crypto.randomUUID();
  const t = input.createdAt ?? now();
  await db.insert(schema.eventOrders).values({
    id,
    tenantId: input.tenantId,
    eventId: input.eventId,
    reservationId: input.reservationId ?? null,
    orderType: input.orderType ?? (input.reservationId ? "TABLE" : "WALKIN"),
    createdByUserId: input.userId,
    sourceUi: "CAMBUSA_ORDINI_SERATA",
    status: input.status,
    zoneId: input.zoneId ?? null,
    version: 1,
    totalCents: input.totalCents ?? 0,
    statusChangedAt: input.statusChangedAt ?? null,
    statusChangedByUserId: null,
    cancelledReason: null,
    createdAt: t,
    updatedAt: t,
  });
  return id;
}

async function insertRawReservationWithPr(input: {
  tenantId: string;
  eventId: string;
  venueTableId: string;
  pax: number;
  prName: string | null;
  status?: "RESERVED" | "SEATED" | "CANCELLED" | "NO_SHOW";
}): Promise<string> {
  const id = crypto.randomUUID();
  const t = now();
  await db.insert(schema.tableReservations).values({
    id,
    tenantId: input.tenantId,
    eventId: input.eventId,
    venueTableId: input.venueTableId,
    guestName: "AN test",
    pax: input.pax,
    status: input.status ?? "RESERVED",
    notes: null,
    prName: input.prName,
    createdAt: t,
    updatedAt: t,
  });
  return id;
}

async function insertClosedEvent(input: {
  tenantId: string;
  locationId: string;
  dateStart: string;
}): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.events).values({
    id,
    tenantId: input.tenantId,
    formatId: null,
    locationId: input.locationId,
    name: `Serata ${input.dateStart.slice(0, 10)}`,
    dateStart: input.dateStart,
    dateEnd: input.dateStart,
    status: "closed",
    visibility: "PRIVATE",
    currency: "EUR",
    createdAt: now(),
  });
  return id;
}

describe("event analytics avanzate (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("AN1: live snapshot — tavoli, sedute, paganti, ingressi, ordini", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const t = now();

    // Tavolo A ACTIVE (5 persone, 3 paganti), tavolo A2 RESERVED.
    await db.insert(schema.eventTableLive).values([
      {
        id: crypto.randomUUID(),
        tenantId: fx.tenantId,
        eventId: fx.eventOpenId,
        venueTableId: fx.venueTableAId,
        liveStatus: "ACTIVE",
        peopleCount: 5,
        payersCount: 3,
        createdAt: t,
        updatedAt: t,
      },
      {
        id: crypto.randomUUID(),
        tenantId: fx.tenantId,
        eventId: fx.eventOpenId,
        venueTableId: fx.venueTableA2Id,
        liveStatus: "RESERVED",
        peopleCount: 0,
        payersCount: 0,
        createdAt: t,
        updatedAt: t,
      },
    ]);

    // Lista PR con 1 ingresso registrato (CHECKED_IN pax 4) + 1 approvato (non entrato).
    const prListId = crypto.randomUUID();
    await db.insert(schema.prLists).values({
      id: prListId,
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      eventId: fx.eventOpenId,
      name: "Lista AN1",
      visibility: "PUBLIC",
      createdAt: t,
    });
    await db.insert(schema.prListEntries).values([
      {
        id: crypto.randomUUID(),
        tenantId: fx.tenantId,
        eventId: fx.eventOpenId,
        prListId,
        userId: null,
        guestName: "Entrato",
        pax: 4,
        status: "CHECKED_IN",
        createdAt: t,
      },
      {
        id: crypto.randomUUID(),
        tenantId: fx.tenantId,
        eventId: fx.eventOpenId,
        prListId,
        userId: null,
        guestName: "Approvato",
        pax: 2,
        status: "APPROVED",
        createdAt: t,
      },
    ]);

    // Ordini: 1 terminato (10000), 1 inviato (5000), 1 bozza.
    await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 10000 });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "INVIATO", totalCents: 5000 });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "BOZZA" });

    const live = await getEventLiveSnapshot(fx.tenantId, fx.eventOpenId);
    // Sede A ha 2 tavoli attivi (A, A2); B è su un'altra sede → escluso.
    expect(live.tables).toEqual({ total: 2, free: 0, reserved: 1, active: 1 });
    expect(live.peopleSeated).toBe(5);
    expect(live.payers).toBe(3);
    expect(live.entrances).toEqual({ entries: 1, pax: 4 });
    expect(live.orders.open).toBe(2); // INVIATO + BOZZA
    expect(live.orders.done).toBe(1);
    expect(live.orders.revenueCentsDone).toBe(10000);
    expect(live.orders.revenueCentsInProgress).toBe(5000);
    expect(typeof live.generatedAt).toBe("string");
  });

  it("AN2: performance PR — conversione lista + fatturato indotto per pr_name", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const t = now();

    const prListId = crypto.randomUUID();
    await db.insert(schema.prLists).values({
      id: prListId,
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      eventId: fx.eventOpenId,
      name: "Marco",
      visibility: "PUBLIC",
      createdAt: t,
    });
    await db.insert(schema.prListEntries).values([
      { id: crypto.randomUUID(), tenantId: fx.tenantId, eventId: fx.eventOpenId, prListId, userId: null, guestName: "g1", pax: 2, status: "APPROVED", createdAt: t },
      { id: crypto.randomUUID(), tenantId: fx.tenantId, eventId: fx.eventOpenId, prListId, userId: null, guestName: "g2", pax: 3, status: "CHECKED_IN", createdAt: t },
      { id: crypto.randomUUID(), tenantId: fx.tenantId, eventId: fx.eventOpenId, prListId, userId: null, guestName: "g3", pax: 5, status: "REJECTED", createdAt: t },
    ]);

    // Prenotazione attribuita a Marco con ordine TERMINATO 8000 (fatturato indotto).
    const resMarco = await insertRawReservationWithPr({ tenantId: fx.tenantId, eventId: fx.eventOpenId, venueTableId: fx.venueTableAId, pax: 4, prName: "Marco" });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 8000, reservationId: resMarco });
    // Anna: solo prenotazione, nessuna lista, nessun ordine.
    await insertRawReservationWithPr({ tenantId: fx.tenantId, eventId: fx.eventOpenId, venueTableId: fx.venueTableA2Id, pax: 2, prName: "Anna" });

    const rows = await getEventPrPerformance(fx.tenantId, fx.eventOpenId);
    expect(rows.length).toBe(2);
    // Ordinati per ricavo indotto desc → Marco prima.
    const marco = rows[0]!;
    expect(marco.prName).toBe("Marco");
    expect(marco.prListId).toBe(prListId);
    expect(marco.invitedEntries).toBe(2);
    expect(marco.invitedPax).toBe(5);
    expect(marco.presentEntries).toBe(1);
    expect(marco.presentPax).toBe(3);
    expect(marco.conversionPct).toBe(60);
    expect(marco.reservations).toBe(1);
    expect(marco.reservationPax).toBe(4);
    expect(marco.ordersDone).toBe(1);
    expect(marco.revenueCentsDone).toBe(8000);

    const anna = rows[1]!;
    expect(anna.prName).toBe("Anna");
    expect(anna.prListId).toBeNull();
    expect(anna.invitedPax).toBe(0);
    expect(anna.conversionPct).toBeNull();
    expect(anna.reservations).toBe(1);
    expect(anna.revenueCentsDone).toBe(0);
  });

  it("AN3: performance tavoli — occupazione, top performer, slot vuoti", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();

    // A: prenotazione attiva pax 4 + ordine terminato 12000. A2: solo cancellata.
    const resA = await insertRawReservationWithPr({ tenantId: fx.tenantId, eventId: fx.eventOpenId, venueTableId: fx.venueTableAId, pax: 4, prName: null, status: "RESERVED" });
    await insertRawReservationWithPr({ tenantId: fx.tenantId, eventId: fx.eventOpenId, venueTableId: fx.venueTableA2Id, pax: 6, prName: null, status: "CANCELLED" });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 12000, reservationId: resA });

    const perf = await getEventTablePerformance(fx.tenantId, fx.eventOpenId);
    expect(perf.totalTables).toBe(2); // A, A2 (B è su altra sede)
    expect(perf.reservedTables).toBe(1);
    expect(perf.occupancyPct).toBe(50);
    expect(perf.tables.length).toBe(2);
    const top = perf.tables[0]!;
    expect(top.code).toBe("T-A");
    expect(top.reservationsActive).toBe(1);
    expect(top.paxActive).toBe(4);
    expect(top.ordersDone).toBe(1);
    expect(top.revenueCentsDone).toBe(12000);
    expect(perf.emptyTables.map((t) => t.code)).toEqual(["T-A2"]);
  });

  it("AN4: stats ordini — tempo medio evasione, volumi per ora, % cancellazioni", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();

    // 2 terminati (120s e 60s), 1 annullato. Volumi per ORA DI ROMA (hourKeyRome):
    // ora 22 → 2 ordini, ora 23 → 1. Timestamp in UTC = ora Roma − 2h (DST giugno).
    await insertRawOrder({
      tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 10000,
      createdAt: "2026-06-15T20:00:00.000Z", statusChangedAt: "2026-06-15T20:02:00.000Z",
    });
    await insertRawOrder({
      tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 5000,
      createdAt: "2026-06-15T20:30:00.000Z", statusChangedAt: "2026-06-15T20:31:00.000Z",
    });
    await insertRawOrder({
      tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "ANNULLATO",
      createdAt: "2026-06-15T21:00:00.000Z",
    });

    const stats = await getEventOrdersStats(fx.tenantId, fx.eventOpenId);
    expect(stats.total).toBe(3);
    expect(stats.done).toBe(2);
    expect(stats.cancelled).toBe(1);
    expect(stats.cancellationPct).toBe(33);
    expect(stats.avgFulfillmentSeconds).toBe(90); // (120 + 60) / 2
    expect(stats.byHour).toEqual([
      { hour: "22", orders: 2, ordersDone: 2, revenueCentsDone: 15000 },
      { hour: "23", orders: 1, ordersDone: 0, revenueCentsDone: 0 },
    ]);
  });

  it("AN5: consumi serata da stock_movements ORDER_CONSUMED, scopati all'evento", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const a = await seedProductZoneStock(fx.tenantId, fx.locationAId, 8000);
    const b = await seedProductZoneStock(fx.tenantId, fx.locationAId, 4000);
    const t = now();

    const orderId = await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 0, zoneId: a.zoneId });

    const mv = (productId: string, fromZoneId: string, quantity: number, sourceId: string) => ({
      id: crypto.randomUUID(),
      tenantId: fx.tenantId,
      type: "ORDER_CONSUMED" as const,
      productId,
      fromZoneId,
      toZoneId: null,
      quantity,
      reason: null,
      note: null,
      sourceType: "event_order" as const,
      sourceId,
      actorUserId: userId,
      createdAt: t,
    });
    await db.insert(schema.stockMovements).values([
      mv(a.productId, a.zoneId, 3, orderId),
      mv(b.productId, b.zoneId, 2, orderId),
      mv(a.productId, a.zoneId, 1, orderId),
    ]);

    // Movimento di un'ALTRA serata: non deve essere conteggiato.
    const otherEvent = await insertClosedEvent({ tenantId: fx.tenantId, locationId: fx.locationAId, dateStart: "2025-01-01T22:00:00.000Z" });
    const otherOrder = await insertRawOrder({ tenantId: fx.tenantId, eventId: otherEvent, userId, status: "TERMINATO", zoneId: a.zoneId });
    await db.insert(schema.stockMovements).values(mv(a.productId, a.zoneId, 50, otherOrder));

    const stats = await getEventConsumptionStats(fx.tenantId, fx.eventOpenId);
    expect(stats.totalQuantity).toBe(6); // 3 + 2 + 1, l'altra serata esclusa
    const prodA = stats.byProduct.find((p) => p.productId === a.productId);
    const prodB = stats.byProduct.find((p) => p.productId === b.productId);
    expect(prodA?.quantity).toBe(4);
    expect(prodB?.quantity).toBe(2);
    const zoneA = stats.byZone.find((z) => z.zoneId === a.zoneId);
    const zoneB = stats.byZone.find((z) => z.zoneId === b.zoneId);
    expect(zoneA).toMatchObject({ quantity: 4, distinctProducts: 1 });
    expect(zoneB).toMatchObject({ quantity: 2, distinctProducts: 1 });
  });

  it("AN6: getRangeAnalytics aggrega le serate nell'intervallo, esclude le altre", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();

    const ea = await insertClosedEvent({ tenantId: fx.tenantId, locationId: fx.locationAId, dateStart: "2026-03-10T22:00:00.000Z" });
    const eb = await insertClosedEvent({ tenantId: fx.tenantId, locationId: fx.locationAId, dateStart: "2026-03-20T22:00:00.000Z" });
    const ec = await insertClosedEvent({ tenantId: fx.tenantId, locationId: fx.locationAId, dateStart: "2026-09-01T22:00:00.000Z" });

    await insertRawOrder({ tenantId: fx.tenantId, eventId: ea, userId, status: "TERMINATO", totalCents: 10000 });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: eb, userId, status: "TERMINATO", totalCents: 5000 });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: eb, userId, status: "BOZZA", totalCents: 999 });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: ec, userId, status: "TERMINATO", totalCents: 99999 });

    const range = await getRangeAnalytics(fx.tenantId, "2026-03-01", "2026-03-31");
    expect(range.eventCount).toBe(2); // EA, EB (EC fuori intervallo, serata aperta fixture su 'now')
    expect(range.analytics.orders.total).toBe(3); // 2 terminati + 1 bozza di EA/EB
    expect(range.analytics.orders.revenueCentsDone).toBe(15000);
    expect(range.analytics.orders.byStatus["TERMINATO"]).toBe(2);

    // Intervallo vuoto → tutti zeri.
    const empty = await getRangeAnalytics(fx.tenantId, "2000-01-01", "2000-12-31");
    expect(empty.eventCount).toBe(0);
    expect(empty.analytics.orders.total).toBe(0);
    expect(empty.analytics.orders.revenueCentsDone).toBe(0);
  });
});

// --- Incasso: modello a pavimento tavolo (2026-07-05) ---
// Ogni tavolo incassa max(consumo ordini TERMINATO, prezzo dei paganti che hanno
// confermato il pagamento). I walk-in si sommano. Prezzi in EUR (×100 = centesimi).

async function insertReservationWithPrices(input: {
  tenantId: string;
  eventId: string;
  venueTableId: string;
  pax: number;
  pricesEur: number[];
  paid: boolean[];
  status?: "RESERVED" | "SEATED" | "CANCELLED" | "NO_SHOW";
}): Promise<string> {
  const id = crypto.randomUUID();
  const t = now();
  await db.insert(schema.tableReservations).values({
    id,
    tenantId: input.tenantId,
    eventId: input.eventId,
    venueTableId: input.venueTableId,
    guestName: "Floor test",
    pax: input.pax,
    status: input.status ?? "SEATED",
    notes: null,
    prName: null,
    paxPricesJson: JSON.stringify(input.pricesEur),
    paxPaidJson: JSON.stringify(input.paid),
    createdAt: t,
    updatedAt: t,
  });
  return id;
}

describe("event analytics — incasso modello a pavimento tavolo", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("consumo sopra il budget + tavolo pagato → incassa il consumo (max)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const resId = await insertReservationWithPrices({
      tenantId: fx.tenantId, eventId: fx.eventOpenId, venueTableId: fx.venueTableAId,
      pax: 2, pricesEur: [150, 150], paid: [true, true],
    });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 45000, reservationId: resId });
    const a = await getEventAnalytics(fx.tenantId, fx.eventOpenId);
    expect(a.orders.revenueCentsDone).toBe(45000); // max(45000, pavimento 30000)
  });

  it("consumo sotto il budget + tavolo pagato → incassa il pavimento (max)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const resId = await insertReservationWithPrices({
      tenantId: fx.tenantId, eventId: fx.eventOpenId, venueTableId: fx.venueTableAId,
      pax: 2, pricesEur: [150, 150], paid: [true, true],
    });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 10000, reservationId: resId });
    const a = await getEventAnalytics(fx.tenantId, fx.eventOpenId);
    expect(a.orders.revenueCentsDone).toBe(30000); // max(10000, pavimento 30000)
  });

  it("tavolo NON pagato → pavimento 0, incassa solo il consumo", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const resId = await insertReservationWithPrices({
      tenantId: fx.tenantId, eventId: fx.eventOpenId, venueTableId: fx.venueTableAId,
      pax: 2, pricesEur: [150, 150], paid: [false, false],
    });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 10000, reservationId: resId });
    const a = await getEventAnalytics(fx.tenantId, fx.eventOpenId);
    expect(a.orders.revenueCentsDone).toBe(10000);
  });

  it("pagamento parziale + nessun ordine → incassa solo la quota pagata", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    await insertReservationWithPrices({
      tenantId: fx.tenantId, eventId: fx.eventOpenId, venueTableId: fx.venueTableAId,
      pax: 2, pricesEur: [150, 150], paid: [true, false],
    });
    const a = await getEventAnalytics(fx.tenantId, fx.eventOpenId);
    expect(a.orders.revenueCentsDone).toBe(15000); // solo 1 pagante su 2
  });

  it("tavolo pagato senza ordini → incasso live = pavimento (pagare aggiorna analytics)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    await insertReservationWithPrices({
      tenantId: fx.tenantId, eventId: fx.eventOpenId, venueTableId: fx.venueTableAId,
      pax: 2, pricesEur: [150, 150], paid: [true, true],
    });
    const live = await getEventLiveSnapshot(fx.tenantId, fx.eventOpenId);
    expect(live.orders.revenueCentsDone).toBe(30000);
    expect(live.orders.done).toBe(0);
  });

  it("walk-in si somma all'incasso tavoli", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const resId = await insertReservationWithPrices({
      tenantId: fx.tenantId, eventId: fx.eventOpenId, venueTableId: fx.venueTableAId,
      pax: 2, pricesEur: [150, 150], paid: [true, true],
    });
    await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 10000, reservationId: resId }); // tavolo max(10000,30000)=30000
    await insertRawOrder({ tenantId: fx.tenantId, eventId: fx.eventOpenId, userId, status: "TERMINATO", totalCents: 5000, orderType: "WALKIN" }); // +5000
    const a = await getEventAnalytics(fx.tenantId, fx.eventOpenId);
    expect(a.orders.revenueCentsDone).toBe(35000);
  });
});
