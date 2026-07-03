/**
 * Realtime ordini (D.11): le route di mutazione ordine pubblicano il dominio `orders`
 * sul bus serata-sync, così la vista Ordini serata (cambusiere) e i badge conteggio
 * della pagina Serate (cameriere) si aggiornano live senza refresh manuale.
 *
 * Verifica direttamente i route handler con sessione JWT forgiata, sottoscrivendo il
 * bus in-memory e asserendo i segnali ricevuti. Copre:
 *   - walkin: nuova bozza → segnale `orders`
 *   - from-cambusa: bozza fresca → `orders`; riuso idempotente (2ª chiamata) → nessun segnale
 *   - send (BOZZA→INVIATO) → `orders`
 *   - cancel (INVIATO→ANNULLATO) → `orders`
 */
import { describe, it, expect, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createSessionToken, getCookieName } from "@/lib/auth";
import {
  subscribeSerataSync,
  type SerataSyncMessage,
} from "@/lib/serata-sync-bus";
import * as eventOrdersService from "@/services/event-orders.service";
import * as reservationsService from "@/services/reservations.service";
import { POST as walkinPOST } from "@/app/api/club/[clubSlug]/event-orders/walkin/route";
import { postDraftOrderForSource } from "@/app/api/club/[clubSlug]/event-orders/post-draft-order";
import { POST as sendPOST } from "@/app/api/club/[clubSlug]/event-orders/[orderId]/send/route";
import { POST as cancelPOST } from "@/app/api/club/[clubSlug]/event-orders/[orderId]/cancel/route";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  seedActiveMenuItem,
} from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedMemberUser(tenantId: string): Promise<string> {
  const userId = crypto.randomUUID();
  await db.insert(schema.users).values({
    id: userId,
    email: `rt-${userId.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Realtime user",
    createdAt: now(),
  });
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId,
    role: "owner",
    scopeType: "ALL",
    scopeLocationIdsJson: null,
    createdAt: now(),
    revokedAt: null,
  });
  return userId;
}

async function cookieFor(userId: string, tenantId: string): Promise<string> {
  const token = await createSessionToken({
    uid: userId,
    email: `${userId.slice(0, 8)}@test.local`,
    name: "Realtime",
    tenantId,
    role: "owner",
  });
  return `${getCookieName()}=${encodeURIComponent(token)}`;
}

function postReq(url: string, cookie: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
}

/** Prodotto + zona abilitata + stock in zona. */
async function seedProductZoneStock(tenantId: string, locationId: string) {
  const t = now();
  const productId = crypto.randomUUID();
  const zoneId = crypto.randomUUID();
  await db.insert(schema.products).values({
    id: productId,
    tenantId,
    name: `RT prod ${productId.slice(0, 6)}`,
    category: "bottiglie",
    defaultPriceCents: 9000,
    createdAt: t,
    updatedAt: t,
  });
  await db.insert(schema.warehouseZones).values({
    id: zoneId,
    tenantId,
    locationId,
    name: `RT zona ${zoneId.slice(0, 8)}`,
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
    quantity: 10,
    qtyReserved: 0,
    updatedAt: t,
  });
  await seedActiveMenuItem(tenantId, productId, 9000);
  return { productId, zoneId };
}

describe("event orders — realtime publish (dominio orders sul bus)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("walkin: nuova bozza pubblica il dominio orders", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fx.tenantId);
    const cookie = await cookieFor(userId, fx.tenantId);

    const msgs: SerataSyncMessage[] = [];
    const unsub = subscribeSerataSync(fx.tenantId, fx.eventOpenId, (m) => msgs.push(m));

    try {
      const res = await walkinPOST(
        postReq(`/api/club/${fx.clubSlug}/event-orders/walkin`, cookie, { eventId: fx.eventOpenId }),
        { params: Promise.resolve({ clubSlug: fx.clubSlug }) }
      );
      expect(res.status).toBe(200);
    } finally {
      unsub();
    }

    expect(msgs.length).toBeGreaterThanOrEqual(1);
    expect(msgs.some((m) => m.domains.includes("orders"))).toBe(true);
  });

  it("from-cambusa: bozza fresca pubblica orders; riuso idempotente non ripubblica", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fx.tenantId);
    const cookie = await cookieFor(userId, fx.tenantId);

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "RT reuse",
      pax: 2,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const reservationId = created.reservation.id;

    const msgs: SerataSyncMessage[] = [];
    const unsub = subscribeSerataSync(fx.tenantId, fx.eventOpenId, (m) => msgs.push(m));

    try {
      // 1ª chiamata: bozza fresca → segnale orders
      const res1 = await postDraftOrderForSource(
        postReq(`/api/club/${fx.clubSlug}/event-orders/from-cambusa`, cookie, {
          eventId: fx.eventOpenId,
          reservationId,
        }),
        fx.clubSlug,
        EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA
      );
      expect(res1.status).toBe(200);
      const freshCount = msgs.filter((m) => m.domains.includes("orders")).length;
      expect(freshCount).toBe(1);

      // 2ª chiamata: riuso idempotente della stessa bozza → nessun nuovo segnale
      const res2 = await postDraftOrderForSource(
        postReq(`/api/club/${fx.clubSlug}/event-orders/from-cambusa`, cookie, {
          eventId: fx.eventOpenId,
          reservationId,
        }),
        fx.clubSlug,
        EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA
      );
      const json2 = (await res2.json()) as { data?: { reused?: boolean } };
      expect(json2.data?.reused).toBe(true);
      const afterReuseCount = msgs.filter((m) => m.domains.includes("orders")).length;
      expect(afterReuseCount).toBe(1);
    } finally {
      unsub();
    }
  });

  it("send e cancel pubblicano il dominio orders", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedMemberUser(fx.tenantId);
    const cookie = await cookieFor(userId, fx.tenantId);
    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId);

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "RT send",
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
    const orderId = draft.orderId;

    const zoneRes = await eventOrdersService.setOrderZone({
      tenantId: fx.tenantId,
      orderId,
      zoneId,
      expectedVersion: 1,
    });
    expect(zoneRes.ok).toBe(true);
    if (!zoneRes.ok) return;

    const itemRes = await eventOrdersService.addOrderItem({
      tenantId: fx.tenantId,
      orderId,
      productId,
      quantity: 2,
      notes: null,
      expectedVersion: zoneRes.newVersion,
    });
    expect(itemRes.ok).toBe(true);
    if (!itemRes.ok) return;

    const msgs: SerataSyncMessage[] = [];
    const unsub = subscribeSerataSync(fx.tenantId, fx.eventOpenId, (m) => msgs.push(m));

    try {
      // BOZZA → INVIATO
      const sendRes = await sendPOST(
        postReq(`/api/club/${fx.clubSlug}/event-orders/${orderId}/send`, cookie, {
          expectedVersion: itemRes.newVersion,
        }),
        { params: Promise.resolve({ clubSlug: fx.clubSlug, orderId }) }
      );
      expect(sendRes.status).toBe(200);
      const sendJson = (await sendRes.json()) as { data?: { newVersion?: number } };
      const versionAfterSend = sendJson.data?.newVersion ?? 0;
      expect(msgs.filter((m) => m.domains.includes("orders")).length).toBe(1);

      // INVIATO → ANNULLATO
      const cancelRes = await cancelPOST(
        postReq(`/api/club/${fx.clubSlug}/event-orders/${orderId}/cancel`, cookie, {
          expectedVersion: versionAfterSend,
          reason: "test realtime cancel",
        }),
        { params: Promise.resolve({ clubSlug: fx.clubSlug, orderId }) }
      );
      expect(cancelRes.status).toBe(200);
      expect(msgs.filter((m) => m.domains.includes("orders")).length).toBe(2);
    } finally {
      unsub();
    }
  });
});
