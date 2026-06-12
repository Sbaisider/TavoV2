/**
 * Coverage mutazioni ordini (spec 2026-05-17/18):
 *   - optimistic concurrency: expectedVersion sbagliata → VERSION_CONFLICT, nessun effetto
 *   - sendOrder con stock insufficiente → STOCK_INSUFFICIENT + stockDetail, rollback completo
 *   - happy path BOZZA→INVIATO→LETTO→TERMINATO con semantica stock
 *     (INVIATO: qty_reserved += N; TERMINATO: quantity -= N e qty_reserved -= N + movimento ORDER_CONSUMED)
 *   - cancel da INVIATO ripristina qty_reserved
 *   - cancel di bozza vuota = DELETE definitivo senza motivo
 *   - sendOrder senza righe → EMPTY_ORDER; senza zona → ZONE_NOT_SET
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as eventOrdersService from "@/services/event-orders.service";
import * as reservationsService from "@/services/reservations.service";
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

async function seedProductZoneStock(
  tenantId: string,
  locationId: string,
  opts: { quantity?: number; priceCents?: number } = {}
) {
  const t = now();
  const productId = crypto.randomUUID();
  const zoneId = crypto.randomUUID();
  await db.insert(schema.products).values({
    id: productId,
    tenantId,
    name: `Gin integration ${productId.slice(0, 6)}`,
    category: "bottiglie",
    defaultPriceCents: opts.priceCents ?? 9000,
    createdAt: t,
    updatedAt: t,
  });
  await db.insert(schema.warehouseZones).values({
    id: zoneId,
    tenantId,
    locationId,
    name: `Bar int ${zoneId.slice(0, 8)}`,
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
    quantity: opts.quantity ?? 10,
    qtyReserved: 0,
    updatedAt: t,
  });
  return { productId, zoneId };
}

async function getStock(zoneId: string, productId: string) {
  const [row] = await db
    .select()
    .from(schema.warehouseStock)
    .where(
      and(eq(schema.warehouseStock.zoneId, zoneId), eq(schema.warehouseStock.productId, productId))
    );
  return row!;
}

/** Bozza TABLE pronta: reservation + draft. Ritorna orderId (version 1). */
async function seedTableDraft(fx: { tenantId: string; eventOpenId: string; venueTableAId: string }, userId: string) {
  const created = await reservationsService.createReservation(fx.tenantId, {
    venueTableId: fx.venueTableAId,
    eventId: fx.eventOpenId,
    guestName: "Mutations",
    pax: 2,
  });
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

describe("event orders — mutazioni (concurrency, stock, transizioni)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("expectedVersion sbagliata → VERSION_CONFLICT senza effetti collaterali", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId } = await seedProductZoneStock(fx.tenantId, fx.locationAId);
    const orderId = await seedTableDraft(fx, userId);

    const stale = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId,
      productId,
      quantity: 1,
      notes: null,
      expectedVersion: 99,
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.code).toBe("VERSION_CONFLICT");

    // Rollback: nessuna riga inserita, version invariata.
    const items = await db
      .select()
      .from(schema.eventOrderItems)
      .where(eq(schema.eventOrderItems.orderId, orderId));
    expect(items.length).toBe(0);
    const [order] = await db
      .select()
      .from(schema.eventOrders)
      .where(eq(schema.eventOrders.id, orderId));
    expect(order?.version).toBe(1);
    expect(order?.totalCents).toBe(0);
  });

  it("sendOrder con stock insufficiente → STOCK_INSUFFICIENT, rollback, BOZZA intatta", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId, {
      quantity: 3,
    });
    const orderId = await seedTableDraft(fx, userId);

    const zoneRes = await eventOrdersService.setOrderZone({
      tenantId: fx.tenantId,
      orderId,
      zoneId,
      expectedVersion: 1,
    });
    expect(zoneRes.ok).toBe(true);
    const add = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId,
      productId,
      quantity: 5, // > 3 disponibili
      notes: null,
      expectedVersion: 2,
    });
    expect(add.ok).toBe(true);

    const sent = await eventOrdersService.sendOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: 3,
      actorUserId: userId,
    });
    expect(sent.ok).toBe(false);
    if (!sent.ok) {
      expect(sent.code).toBe("STOCK_INSUFFICIENT");
      expect(sent.stockDetail).toMatchObject({
        productId,
        requested: 5,
        available: 3,
      });
    }

    // Rollback: niente impegno stock, ordine resta BOZZA versione 3.
    const stock = await getStock(zoneId, productId);
    expect(stock.qtyReserved).toBe(0);
    const [order] = await db
      .select()
      .from(schema.eventOrders)
      .where(eq(schema.eventOrders.id, orderId));
    expect(order?.status).toBe("BOZZA");
    expect(order?.version).toBe(3);
  });

  it("happy path BOZZA→INVIATO→LETTO→TERMINATO con semantica stock + movimento", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId, {
      quantity: 10,
      priceCents: 5000,
    });
    const orderId = await seedTableDraft(fx, userId);

    const zoneRes = await eventOrdersService.setOrderZone({
      tenantId: fx.tenantId,
      orderId,
      zoneId,
      expectedVersion: 1,
    });
    expect(zoneRes.ok).toBe(true);
    const add = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId,
      productId,
      quantity: 4,
      notes: null,
      expectedVersion: 2,
    });
    expect(add.ok).toBe(true);
    if (!add.ok) return;
    expect(add.totalCents).toBe(20000); // 4 × 5000, snapshot prezzo all'aggiunta

    // INVIATO: qty_reserved += 4, quantity invariata.
    const sent = await eventOrdersService.sendOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: 3,
      actorUserId: userId,
    });
    expect(sent.ok).toBe(true);
    let stock = await getStock(zoneId, productId);
    expect(stock.quantity).toBe(10);
    expect(stock.qtyReserved).toBe(4);

    // LETTO: nessun effetto stock.
    const read = await eventOrdersService.markOrderRead({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: 4,
      actorUserId: userId,
    });
    expect(read.ok).toBe(true);
    stock = await getStock(zoneId, productId);
    expect(stock.quantity).toBe(10);
    expect(stock.qtyReserved).toBe(4);

    // TERMINATO: quantity -= 4, qty_reserved -= 4, movimento ORDER_CONSUMED.
    const done = await eventOrdersService.markOrderDone({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: 5,
      actorUserId: userId,
    });
    expect(done.ok).toBe(true);
    stock = await getStock(zoneId, productId);
    expect(stock.quantity).toBe(6);
    expect(stock.qtyReserved).toBe(0);

    const movements = await db
      .select()
      .from(schema.stockMovements)
      .where(
        and(
          eq(schema.stockMovements.sourceId, orderId),
          eq(schema.stockMovements.type, "ORDER_CONSUMED")
        )
      );
    expect(movements.length).toBe(1);
    expect(movements[0]?.quantity).toBe(4);
    expect(movements[0]?.fromZoneId).toBe(zoneId);

    const [order] = await db
      .select()
      .from(schema.eventOrders)
      .where(eq(schema.eventOrders.id, orderId));
    expect(order?.status).toBe("TERMINATO");
    expect(order?.statusChangedByUserId).toBe(userId);
  });

  it("cancel da INVIATO ripristina qty_reserved e registra motivo", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId);
    const orderId = await seedTableDraft(fx, userId);

    expect(
      (
        await eventOrdersService.setOrderZone({
          tenantId: fx.tenantId,
          orderId,
          zoneId,
          expectedVersion: 1,
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await eventOrdersService.addOrderItem({
          tenantId: fx.tenantId,
          orderId,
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
          orderId,
          expectedVersion: 3,
          actorUserId: userId,
        })
      ).ok
    ).toBe(true);
    expect((await getStock(zoneId, productId)).qtyReserved).toBe(2);

    const cancelled = await eventOrdersService.cancelOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: 4,
      actorUserId: userId,
      reason: "Cliente andato via",
    });
    expect(cancelled.ok).toBe(true);
    if (cancelled.ok) expect(cancelled.deleted).toBe(false);

    const stock = await getStock(zoneId, productId);
    expect(stock.qtyReserved).toBe(0);
    expect(stock.quantity).toBe(10); // mai consumato

    const [order] = await db
      .select()
      .from(schema.eventOrders)
      .where(eq(schema.eventOrders.id, orderId));
    expect(order?.status).toBe("ANNULLATO");
    expect(order?.cancelledReason).toBe("Cliente andato via");
  });

  it("cancel di bozza vuota = DELETE definitivo senza motivo", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const orderId = await seedTableDraft(fx, userId);

    const cancelled = await eventOrdersService.cancelOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: 1,
      actorUserId: userId,
      reason: "",
    });
    expect(cancelled.ok).toBe(true);
    if (cancelled.ok) expect(cancelled.deleted).toBe(true);

    const rows = await db
      .select()
      .from(schema.eventOrders)
      .where(eq(schema.eventOrders.id, orderId));
    expect(rows.length).toBe(0);
  });

  it("cancel di bozza con righe richiede motivo (CANCEL_REASON_REQUIRED)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId } = await seedProductZoneStock(fx.tenantId, fx.locationAId);
    const orderId = await seedTableDraft(fx, userId);

    expect(
      (
        await eventOrdersService.addOrderItem({
          tenantId: fx.tenantId,
          orderId,
          productId,
          quantity: 1,
          notes: null,
          expectedVersion: 1,
        })
      ).ok
    ).toBe(true);

    const noReason = await eventOrdersService.cancelOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: 2,
      actorUserId: userId,
      reason: "  ",
    });
    expect(noReason.ok).toBe(false);
    if (!noReason.ok) expect(noReason.code).toBe("CANCEL_REASON_REQUIRED");
  });

  it("sendOrder: senza zona → ZONE_NOT_SET; con zona ma senza righe → EMPTY_ORDER", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId);
    const orderId = await seedTableDraft(fx, userId);

    const noZone = await eventOrdersService.sendOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: 1,
      actorUserId: userId,
    });
    expect(noZone.ok).toBe(false);
    if (!noZone.ok) expect(noZone.code).toBe("ZONE_NOT_SET");

    expect(
      (
        await eventOrdersService.setOrderZone({
          tenantId: fx.tenantId,
          orderId,
          zoneId,
          expectedVersion: 1,
        })
      ).ok
    ).toBe(true);

    const empty = await eventOrdersService.sendOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: 2,
      actorUserId: userId,
    });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.code).toBe("EMPTY_ORDER");
  });
});
