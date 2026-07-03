/**
 * Spec §10 (chiusura serata) + amendment 2026-05-18 W2:
 *   1. Mutazioni su ordini di serata chiusa → EVENT_NOT_OPEN (le bozze TABLE
 *      sopravvivono alla chiusura e devono diventare read-only).
 *   2. Alla transizione open→closed le bozze walk-in non inviate vengono
 *      eliminate; bozze TABLE e ordini inviati restano (snapshot storico).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as eventOrdersService from "@/services/event-orders.service";
import * as eventService from "@/services/event.service";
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
    email: `int-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Integration user",
    createdAt: now(),
  });
  return id;
}

async function seedProductZoneStock(tenantId: string, locationId: string) {
  const t = now();
  const productId = crypto.randomUUID();
  const zoneId = crypto.randomUUID();
  await db.insert(schema.products).values({
    id: productId,
    tenantId,
    name: "Vodka integration",
    category: "bottiglie",
    defaultPriceCents: 12000,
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
    quantity: 100,
    qtyReserved: 0,
    updatedAt: t,
  });
  await seedActiveMenuItem(tenantId, productId, 12000);
  return { productId, zoneId };
}

describe("event orders — serata chiusa (guard mutazioni + cleanup walk-in)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("mutazioni su bozza TABLE di serata chiusa → EVENT_NOT_OPEN", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId);

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Guard chiusura",
      pax: 2,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const draft = await eventOrdersService.createOrGetDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      reservationId: created.reservation.id,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;

    // Mentre la serata è aperta: zona + riga passano (sanity, version 1→3).
    const zoneRes = await eventOrdersService.setOrderZone({
      tenantId: fx.tenantId,
      orderId: draft.orderId,
      zoneId,
      expectedVersion: 1,
    });
    expect(zoneRes.ok).toBe(true);
    const addRes = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId: draft.orderId,
      productId,
      quantity: 2,
      notes: null,
      expectedVersion: 2,
    });
    expect(addRes.ok).toBe(true);
    if (!addRes.ok) return;

    // Chiusura serata.
    const closed = await eventService.transitionEventStatus(fx.eventOpenId, "closed", userId);
    expect(closed.ok).toBe(true);

    // La bozza TABLE resta in DB con status BOZZA (spec §10 nota)...
    const surviving = await db
      .select()
      .from(schema.eventOrders)
      .where(eq(schema.eventOrders.id, draft.orderId));
    expect(surviving.length).toBe(1);
    expect(surviving[0]?.status).toBe("BOZZA");

    // ...ma ogni mutazione viene rifiutata con EVENT_NOT_OPEN.
    const addClosed = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId: draft.orderId,
      productId,
      quantity: 1,
      notes: null,
      expectedVersion: 3,
    });
    expect(addClosed.ok).toBe(false);
    if (!addClosed.ok) expect(addClosed.code).toBe("EVENT_NOT_OPEN");

    const updClosed = await eventOrdersService.updateOrderItem({
      tenantId: fx.tenantId,
      itemId: addRes.itemId,
      quantity: 5,
      expectedVersion: 3,
    });
    expect(updClosed.ok).toBe(false);
    if (!updClosed.ok) expect(updClosed.code).toBe("EVENT_NOT_OPEN");

    const delClosed = await eventOrdersService.removeOrderItem({
      tenantId: fx.tenantId,
      itemId: addRes.itemId,
      expectedVersion: 3,
    });
    expect(delClosed.ok).toBe(false);
    if (!delClosed.ok) expect(delClosed.code).toBe("EVENT_NOT_OPEN");

    const zoneClosed = await eventOrdersService.setOrderZone({
      tenantId: fx.tenantId,
      orderId: draft.orderId,
      zoneId,
      expectedVersion: 3,
    });
    expect(zoneClosed.ok).toBe(false);
    if (!zoneClosed.ok) expect(zoneClosed.code).toBe("EVENT_NOT_OPEN");
  });

  it("chiusura serata elimina bozze WALKIN, conserva bozze TABLE e walk-in inviati", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId);

    // Bozza walk-in vuota.
    const walkinEmpty = await eventOrdersService.createWalkinDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(walkinEmpty.ok).toBe(true);
    if (!walkinEmpty.ok) return;

    // Bozza walk-in con riga (resta BOZZA, non inviata).
    const walkinWithItem = await eventOrdersService.createWalkinDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(walkinWithItem.ok).toBe(true);
    if (!walkinWithItem.ok) return;
    const addItem = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId: walkinWithItem.orderId,
      productId,
      quantity: 3,
      notes: null,
      expectedVersion: 1,
    });
    expect(addItem.ok).toBe(true);

    // Walk-in inviato (zone + riga + send): deve sopravvivere alla chiusura.
    const walkinSent = await eventOrdersService.createWalkinDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(walkinSent.ok).toBe(true);
    if (!walkinSent.ok) return;
    const sentZone = await eventOrdersService.setOrderZone({
      tenantId: fx.tenantId,
      orderId: walkinSent.orderId,
      zoneId,
      expectedVersion: 1,
    });
    expect(sentZone.ok).toBe(true);
    const sentAdd = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId: walkinSent.orderId,
      productId,
      quantity: 1,
      notes: null,
      expectedVersion: 2,
    });
    expect(sentAdd.ok).toBe(true);
    const sent = await eventOrdersService.sendOrder({
      tenantId: fx.tenantId,
      orderId: walkinSent.orderId,
      expectedVersion: 3,
      actorUserId: userId,
    });
    expect(sent.ok).toBe(true);

    // Bozza TABLE: deve sopravvivere alla chiusura (spec §10 nota).
    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Bozza superstite",
      pax: 4,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const tableDraft = await eventOrdersService.createOrGetDraftOrder({
      tenantId: fx.tenantId,
      userId,
      eventId: fx.eventOpenId,
      reservationId: created.reservation.id,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(tableDraft.ok).toBe(true);
    if (!tableDraft.ok) return;

    // Chiusura serata.
    const closed = await eventService.transitionEventStatus(fx.eventOpenId, "closed", userId);
    expect(closed.ok).toBe(true);

    const remaining = await db
      .select()
      .from(schema.eventOrders)
      .where(eq(schema.eventOrders.eventId, fx.eventOpenId));
    const remainingIds = new Set(remaining.map((o) => o.id));

    // Bozze walk-in (vuota e con riga) eliminate.
    expect(remainingIds.has(walkinEmpty.orderId)).toBe(false);
    expect(remainingIds.has(walkinWithItem.orderId)).toBe(false);
    // Walk-in INVIATO e bozza TABLE conservati.
    expect(remainingIds.has(walkinSent.orderId)).toBe(true);
    expect(remainingIds.has(tableDraft.orderId)).toBe(true);
    expect(remaining.find((o) => o.id === walkinSent.orderId)?.status).toBe("INVIATO");
    expect(remaining.find((o) => o.id === tableDraft.orderId)?.status).toBe("BOZZA");

    // Le righe della bozza walk-in eliminata sono andate via in cascade.
    const orphanItems = await db
      .select()
      .from(schema.eventOrderItems)
      .where(eq(schema.eventOrderItems.orderId, walkinWithItem.orderId));
    expect(orphanItems.length).toBe(0);

    // Audit log della pulizia registrato.
    const audit = await db
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityId, fx.eventOpenId));
    expect(
      audit.some((a) => a.action === "event.closed.walkin_drafts_cleanup")
    ).toBe(true);
  });
});
