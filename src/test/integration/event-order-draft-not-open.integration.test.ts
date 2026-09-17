/**
 * Test 4 (Cambusa spec): POST from-cambusa su serata non `open` → EVENT_NOT_OPEN, envelope API, nessuna riga in event_orders.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createSessionToken, getCookieName } from "@/lib/auth";
import { postDraftOrderForSource } from "@/app/api/club/[clubSlug]/event-orders/post-draft-order";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import { LIVE_CONTEXT_CODES } from "@/lib/live-context-codes";
import { ORDER_REQUIRES_OPEN_SERATA_MESSAGE } from "@/lib/orders/order-draft-domain";
import * as reservationsService from "@/services/reservations.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

async function seedFixtureUser(): Promise<{ id: string; email: string; displayName: string }> {
  const id = crypto.randomUUID();
  const email = `fx-${id.slice(0, 8)}@test.local`;
  await db.insert(schema.users).values({
    id,
    email,
    passwordHash: "x",
    displayName: "Fixture User",
    createdAt: new Date().toISOString(),
  });
  return { id, email, displayName: "Fixture User" };
}

describe("event order draft — serata non aperta (Test 4 API + DB)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error(
        "Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db → tavo-reservations-integration.db)."
      );
    }
  });

  it("POST from-cambusa: envelope { ok:false, error:{code,message}, requestId }, HTTP 409, zero event_orders", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const t = new Date().toISOString();

    // TS-0.2: il DB di test nasce vuoto dalle migrazioni — l'utente si crea qui.
    const user = await seedFixtureUser();

    await db.insert(schema.memberships).values({
      id: crypto.randomUUID(),
      tenantId: fx.tenantId,
      userId: user.id,
      role: "manager",
      scopeType: "ALL",
      scopeLocationIdsJson: null,
      createdAt: t,
      revokedAt: null,
    });

    const created = await reservationsService.createReservation(fx.tenantId, {
      venueTableId: fx.venueTableAId,
      eventId: fx.eventOpenId,
      guestName: "Test guest",
      pax: 2,
    }, "audit-actor-test");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const reservationId = created.reservation.id;

    await db.update(schema.events).set({ status: "scheduled" }).where(eq(schema.events.id, fx.eventOpenId));

    const token = await createSessionToken({
      uid: user.id,
      email: user.email,
      name: user.displayName,
      tenantId: fx.tenantId,
      role: "manager",
    });
    const cookie = `${getCookieName()}=${encodeURIComponent(token)}`;
    const requestId = "integration-test-event-order-draft-4";

    const req = new NextRequest(`http://localhost/api/club/${encodeURIComponent(fx.clubSlug)}/event-orders/from-cambusa`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        "x-request-id": requestId,
      },
      body: JSON.stringify({ eventId: fx.eventOpenId, reservationId }),
    });

    const res = await postDraftOrderForSource(req, fx.clubSlug, EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA);
    expect(res.status).toBe(409);

    const json = (await res.json()) as Record<string, unknown>;
    expect(json.ok).toBe(false);
    expect(json.requestId).toBe(requestId);
    const err = json.error as Record<string, unknown>;
    expect(err.code).toBe(LIVE_CONTEXT_CODES.EVENT_NOT_OPEN);
    expect(err.message).toBe(ORDER_REQUIRES_OPEN_SERATA_MESSAGE);

    const orderRows = await db
      .select({ id: schema.eventOrders.id })
      .from(schema.eventOrders)
      .where(eq(schema.eventOrders.reservationId, reservationId));
    expect(orderRows.length).toBe(0);
  });
});
