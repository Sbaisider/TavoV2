/**
 * NW — invio ordine (BOZZA → INVIATO) notifica il reparto cambusa (ruolo "cambusa"),
 * escluso chi ha inviato l'ordine. Membri con altri ruoli (manager/owner) non ricevono
 * la notifica `event_order_new`. Il trasporto push è mockato (verifichiamo solo la
 * notifica in-app).
 */
import { describe, it, expect, beforeAll, vi } from "vitest";
import { and, eq } from "drizzle-orm";

vi.mock("@/lib/push", () => ({
  pushEnabled: () => false,
  sendWebPush: async () => {},
}));

import { db } from "@/db";
import * as schema from "@/db/schema";
import * as eventOrdersService from "@/services/event-orders.service";
import * as reservationsService from "@/services/reservations.service";
import {
  seedTenantLocationsOpenEventAndVenueTables,
  seedActiveMenuItem,
} from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();
const flushPush = () => new Promise((r) => setTimeout(r, 20));

async function seedUser(displayName: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `nn-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName,
    createdAt: now(),
  });
  return id;
}

async function seedMembership(
  tenantId: string,
  userId: string,
  role: "owner" | "manager" | "cambusa"
) {
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId,
    role,
    scopeType: "ALL",
    scopeLocationIdsJson: null,
    createdAt: now(),
    revokedAt: null,
  });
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
    name: `NN prod ${productId.slice(0, 6)}`,
    category: "bottiglie",
    defaultPriceCents: menuPriceCents,
    createdAt: t,
    updatedAt: t,
  });
  await db.insert(schema.warehouseZones).values({
    id: zoneId,
    tenantId,
    locationId,
    name: `NN bar ${zoneId.slice(0, 8)}`,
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

async function currentVersion(orderId: string): Promise<number> {
  const [o] = await db.select().from(schema.eventOrders).where(eq(schema.eventOrders.id, orderId));
  return o!.version;
}

async function notificationsFor(userId: string, type: string) {
  return db
    .select()
    .from(schema.notifications)
    .where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.type, type)));
}

describe("event orders — notifica nuovo ordine alla cambusa", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("invio ordine → notifica event_order_new al cambusiere, non al mittente né al manager", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    // Mittente = cambusiere che crea/invia (deve essere ESCLUSO).
    const senderId = await seedUser("Cambusiere mittente");
    await seedMembership(fx.tenantId, senderId, "cambusa");
    // Altro cambusiere = destinatario atteso.
    const cambusaId = await seedUser("Cambusiere ricevente");
    await seedMembership(fx.tenantId, cambusaId, "cambusa");
    // Manager = NON deve ricevere (ruolo diverso).
    const managerId = await seedUser("Manager");
    await seedMembership(fx.tenantId, managerId, "manager");

    const { productId, zoneId } = await seedProductZoneStock(fx.tenantId, fx.locationAId, 5000);

    // Prenotazione senza prezzi paganti → nessun budget, invio diretto.
    const reservation = await reservationsService.createReservation(
      fx.tenantId,
      { venueTableId: fx.venueTableAId, eventId: fx.eventOpenId, guestName: "NN", pax: 2 },
      "audit-actor-test"
    );
    expect(reservation.ok).toBe(true);
    if (!reservation.ok) return;

    const draft = await eventOrdersService.createOrGetDraftOrder({
      tenantId: fx.tenantId,
      userId: senderId,
      eventId: fx.eventOpenId,
      reservationId: reservation.reservation.id,
      sourceUi: "CAMBUSA_ORDINI_SERATA",
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    const orderId = draft.orderId;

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
      quantity: 1,
      notes: null,
      expectedVersion: await currentVersion(orderId),
    });
    expect(add.ok).toBe(true);

    const sent = await eventOrdersService.sendOrder({
      tenantId: fx.tenantId,
      orderId,
      expectedVersion: await currentVersion(orderId),
      actorUserId: senderId,
    });
    expect(sent.ok).toBe(true);
    await flushPush();

    // Destinatario cambusa: 1 notifica.
    const toCambusa = await notificationsFor(cambusaId, "event_order_new");
    expect(toCambusa.length).toBe(1);
    expect(toCambusa[0]?.title).toBe("Nuovo ordine");

    // Deep-link: il meta porta lo slug del club, così il click apre la vista cambusa giusta.
    const [tenantRow] = await db
      .select({ slug: schema.tenants.slug })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, fx.tenantId));
    const meta = JSON.parse(toCambusa[0]?.metaJson ?? "{}") as Record<string, unknown>;
    expect(meta.clubSlug).toBe(tenantRow?.slug);
    expect(meta.orderId).toBe(orderId);

    // Mittente (anche se cambusiere) e manager: nessuna notifica.
    expect((await notificationsFor(senderId, "event_order_new")).length).toBe(0);
    expect((await notificationsFor(managerId, "event_order_new")).length).toBe(0);
  });
});
