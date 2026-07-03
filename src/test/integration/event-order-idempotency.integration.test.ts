/**
 * HC1/HC2 — Idempotenza end-to-end dei route ordini.
 *
 * Esercita i ROUTE handler reali (non solo il wrapper lib): un secondo POST con la
 * STESSA `Idempotency-Key` e stesso payload è un replay → niente riga duplicata
 * (items, HC1), niente doppio scalo stock / doppia transizione (send + mark-done, HC2);
 * la risposta in replay porta l'header `idempotent-replay: true` e lo stesso body.
 *
 * I "controlli" provano che il dedup è guidato dalla chiave: con una chiave DIVERSA il
 * secondo invio non è un replay (e i guard version/status restano comunque sicuri).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as eventOrdersService from "@/services/event-orders.service";
import * as reservationsService from "@/services/reservations.service";
import { createSessionToken, getCookieName } from "@/lib/auth";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  seedActiveMenuItem,
} from "./reservations-domain.fixtures";

import { POST as itemsPOST } from "@/app/api/club/[clubSlug]/event-orders/[orderId]/items/route";
import { POST as sendPOST } from "@/app/api/club/[clubSlug]/event-orders/[orderId]/send/route";
import { POST as markDonePOST } from "@/app/api/club/[clubSlug]/event-orders/[orderId]/mark-done/route";

const now = () => new Date().toISOString();

async function seedMemberUser(tenantId: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `idem-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Idem user",
    createdAt: now(),
  });
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId: id,
    role: "owner",
    scopeType: "ALL",
    scopeLocationIdsJson: null,
    createdAt: now(),
    revokedAt: null,
  });
  return id;
}

async function sessionCookie(userId: string, tenantId: string): Promise<string> {
  const token = await createSessionToken({
    uid: userId,
    userId,
    email: `${userId.slice(0, 8)}@test.local`,
    name: "Idem",
    tenantId,
    role: "owner",
  });
  return `${getCookieName()}=${encodeURIComponent(token)}`;
}

async function seedProductZoneStock(tenantId: string, locationId: string, quantity = 10) {
  const t = now();
  const productId = crypto.randomUUID();
  const zoneId = crypto.randomUUID();
  await db.insert(schema.products).values({
    id: productId,
    tenantId,
    name: `Gin idem ${productId.slice(0, 6)}`,
    category: "bottiglie",
    defaultPriceCents: 5000,
    createdAt: t,
    updatedAt: t,
  });
  await db.insert(schema.warehouseZones).values({
    id: zoneId,
    tenantId,
    locationId,
    name: `Bar idem ${zoneId.slice(0, 8)}`,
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
    quantity,
    qtyReserved: 0,
    updatedAt: t,
  });
  await seedActiveMenuItem(tenantId, productId, 5000, true);
  return { productId, zoneId };
}

async function seedTableDraft(
  fx: { tenantId: string; eventOpenId: string; venueTableAId: string },
  userId: string
): Promise<string> {
  const created = await reservationsService.createReservation(fx.tenantId, {
    venueTableId: fx.venueTableAId,
    eventId: fx.eventOpenId,
    guestName: "Idem",
    pax: 2,
  }, "audit-actor-test");
  if (!created.ok) throw new Error("reservation seed failed");
  const draft = await eventOrdersService.createOrGetDraftOrder({
    tenantId: fx.tenantId,
    userId,
    eventId: fx.eventOpenId,
    reservationId: created.reservation.id,
    sourceUi: "CAMBUSA_ORDINI_SERATA",
  });
  if (!draft.ok) throw new Error("draft seed failed");
  return draft.orderId;
}

function ctx(clubSlug: string, orderId: string) {
  return { params: Promise.resolve({ clubSlug, orderId }) };
}

function postReq(
  clubSlug: string,
  orderId: string,
  segment: string,
  opts: { cookie: string; idemKey?: string; body: unknown }
): NextRequest {
  const headers = new Headers();
  headers.set("cookie", opts.cookie);
  headers.set("content-type", "application/json");
  if (opts.idemKey) headers.set("idempotency-key", opts.idemKey);
  return new NextRequest(
    `http://localhost/api/club/${clubSlug}/event-orders/${orderId}/${segment}`,
    { method: "POST", headers, body: JSON.stringify(opts.body) }
  );
}

async function jsonOf(res: Response): Promise<{ ok: boolean; data?: { itemId?: string; newVersion?: number }; error?: { code: string } }> {
  return JSON.parse(await res.clone().text());
}

async function itemRows(orderId: string) {
  return db.select().from(schema.eventOrderItems).where(eq(schema.eventOrderItems.orderId, orderId));
}
async function orderRow(orderId: string) {
  const [o] = await db.select().from(schema.eventOrders).where(eq(schema.eventOrders.id, orderId));
  return o!;
}
async function stockRow(zoneId: string, productId: string) {
  const [s] = await db
    .select()
    .from(schema.warehouseStock)
    .where(and(eq(schema.warehouseStock.zoneId, zoneId), eq(schema.warehouseStock.productId, productId)));
  return s!;
}

describe("event orders — idempotenza route (HC1/HC2)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("HC1 items: stessa Idempotency-Key → una sola riga, replay in cache; chiave diversa → seconda riga", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fx.tenantId);
    const cookie = await sessionCookie(userId, fx.tenantId);
    const { productId } = await seedProductZoneStock(fx.tenantId, fx.locationAId);
    const orderId = await seedTableDraft(fx, userId); // version 1

    const body = { productId, quantity: 1, expectedVersion: 1 };
    const first = await itemsPOST(
      postReq(fx.clubSlug, orderId, "items", { cookie, idemKey: "K-item", body }),
      ctx(fx.clubSlug, orderId)
    );
    expect(first.status).toBe(200);
    const firstJson = await jsonOf(first);
    const firstItemId = firstJson.data?.itemId;
    expect(firstItemId).toBeTruthy();

    // Replay: STESSA chiave + STESSO body → niente seconda riga, risposta in cache.
    const replay = await itemsPOST(
      postReq(fx.clubSlug, orderId, "items", { cookie, idemKey: "K-item", body }),
      ctx(fx.clubSlug, orderId)
    );
    expect(replay.status).toBe(200);
    expect(replay.headers.get("idempotent-replay")).toBe("true");
    expect((await jsonOf(replay)).data?.itemId).toBe(firstItemId);
    expect((await itemRows(orderId)).length).toBe(1);
    expect((await orderRow(orderId)).version).toBe(2); // bump una volta sola

    // Controllo: chiave DIVERSA (intento distinto) → seconda riga, version a 3.
    const second = await itemsPOST(
      postReq(fx.clubSlug, orderId, "items", {
        cookie,
        idemKey: "K-item-2",
        body: { productId, quantity: 1, expectedVersion: 2 },
      }),
      ctx(fx.clubSlug, orderId)
    );
    expect(second.status).toBe(200);
    expect((await itemRows(orderId)).length).toBe(2);
    expect((await orderRow(orderId)).version).toBe(3);
  });

  it("HC2 send: stessa Idempotency-Key → INVIATO una volta, stock impegnato una volta, replay non-409", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fx.tenantId);
    const cookie = await sessionCookie(userId, fx.tenantId);
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId);
    const orderId = await seedTableDraft(fx, userId); // v1

    // Setup via service: zona (v2) + riga qty 2 (v3).
    expect((await eventOrdersService.setOrderZone({ tenantId: fx.tenantId, orderId, zoneId, expectedVersion: 1 })).ok).toBe(true);
    expect((await eventOrdersService.addOrderItem({ tenantId: fx.tenantId, orderId, productId, quantity: 2, notes: null, expectedVersion: 2 })).ok).toBe(true);

    const body = { expectedVersion: 3 };
    const first = await sendPOST(
      postReq(fx.clubSlug, orderId, "send", { cookie, idemKey: "K-send", body }),
      ctx(fx.clubSlug, orderId)
    );
    expect(first.status).toBe(200);
    expect((await jsonOf(first)).data?.newVersion).toBe(4);
    expect((await orderRow(orderId)).status).toBe("INVIATO");
    expect((await stockRow(zoneId, productId)).qtyReserved).toBe(2);

    // Replay stessa chiave → 200 in cache, NON 409; stock NON raddoppia.
    const replay = await sendPOST(
      postReq(fx.clubSlug, orderId, "send", { cookie, idemKey: "K-send", body }),
      ctx(fx.clubSlug, orderId)
    );
    expect(replay.status).toBe(200);
    expect(replay.headers.get("idempotent-replay")).toBe("true");
    expect((await stockRow(zoneId, productId)).qtyReserved).toBe(2);
    expect((await orderRow(orderId)).version).toBe(4); // nessun ulteriore bump

    // Controllo: chiave DIVERSA, stesso body → il guard di stato risponde 409 (no replay),
    // ma lo stock resta impegnato una volta sola (sicurezza version/status).
    const other = await sendPOST(
      postReq(fx.clubSlug, orderId, "send", { cookie, idemKey: "K-send-2", body }),
      ctx(fx.clubSlug, orderId)
    );
    expect(other.status).toBe(409);
    expect((await stockRow(zoneId, productId)).qtyReserved).toBe(2);
  });

  it("HC2 mark-done: stessa Idempotency-Key → TERMINATO una volta, consumo stock una volta", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fx.tenantId);
    const cookie = await sessionCookie(userId, fx.tenantId);
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId, 10);
    const orderId = await seedTableDraft(fx, userId); // v1

    expect((await eventOrdersService.setOrderZone({ tenantId: fx.tenantId, orderId, zoneId, expectedVersion: 1 })).ok).toBe(true);
    expect((await eventOrdersService.addOrderItem({ tenantId: fx.tenantId, orderId, productId, quantity: 2, notes: null, expectedVersion: 2 })).ok).toBe(true);
    expect((await eventOrdersService.sendOrder({ tenantId: fx.tenantId, orderId, expectedVersion: 3, actorUserId: userId })).ok).toBe(true); // INVIATO v4, reserved 2

    const body = { expectedVersion: 4 };
    const first = await markDonePOST(
      postReq(fx.clubSlug, orderId, "mark-done", { cookie, idemKey: "K-done", body }),
      ctx(fx.clubSlug, orderId)
    );
    expect(first.status).toBe(200);
    expect((await orderRow(orderId)).status).toBe("TERMINATO");
    let stock = await stockRow(zoneId, productId);
    expect(stock.quantity).toBe(8); // 10 - 2 consumati
    expect(stock.qtyReserved).toBe(0);

    // Replay → cache, niente doppio consumo.
    const replay = await markDonePOST(
      postReq(fx.clubSlug, orderId, "mark-done", { cookie, idemKey: "K-done", body }),
      ctx(fx.clubSlug, orderId)
    );
    expect(replay.status).toBe(200);
    expect(replay.headers.get("idempotent-replay")).toBe("true");
    stock = await stockRow(zoneId, productId);
    expect(stock.quantity).toBe(8); // invariato, NON 6
    expect(stock.qtyReserved).toBe(0);

    // Una sola riga di movimento ORDER_CONSUMED.
    const movements = await db
      .select()
      .from(schema.stockMovements)
      .where(and(eq(schema.stockMovements.sourceId, orderId), eq(schema.stockMovements.type, "ORDER_CONSUMED")));
    expect(movements.length).toBe(1);
  });
});
