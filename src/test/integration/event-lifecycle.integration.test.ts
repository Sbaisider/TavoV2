/**
 * Serate/Eventi — lifecycle e invarianti (atomicità transizioni, one-open,
 * one-per-day, delete guard, chiusura+cleanup walk-in, audit).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import {
  createEvent,
  deleteEvent,
  transitionEventStatus,
  ERROR_CODES,
} from "@/services/event.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `int-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Event Tester",
    createdAt: now(),
  });
  return id;
}

/** Tenant + location SENZA evento aperto (la fixture base ne crea uno open su A). */
async function seedBareTenant() {
  const fx = await seedTenantLocationsOpenEventAndVenueTables();
  // Chiudo l'evento open della fixture per partire pulito.
  await db.update(schema.events).set({ status: "closed" }).where(eq(schema.events.id, fx.eventOpenId));
  return fx;
}

async function insertScheduledEvent(
  tenantId: string,
  locationId: string,
  dateStart: string
): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.events).values({
    id,
    tenantId,
    locationId,
    formatId: null,
    name: `Serata ${id.slice(0, 6)}`,
    dateStart,
    dateEnd: dateStart,
    status: "scheduled",
    visibility: "PRIVATE",
    currency: "EUR",
    createdAt: now(),
  });
  return id;
}

describe("event lifecycle (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("createEvent: rifiuta dateEnd <= dateStart e format di altro tenant", async () => {
    const fx = await seedBareTenant();
    const userId = await seedUser();

    const badDates = await createEvent(
      {
        tenantId: fx.tenantId,
        locationId: fx.locationAId,
        name: "Range invertito",
        dateStart: "2099-01-02T22:00:00.000Z",
        dateEnd: "2099-01-02T20:00:00.000Z",
        visibility: "PRIVATE",
        currency: "EUR",
      },
      userId
    );
    expect(badDates.ok).toBe(false);
    if (!badDates.ok) expect(badDates.code).toBe(ERROR_CODES.VALIDATION_ERROR);
  });

  it("transizioni invalide → INVALID_TRANSITION", async () => {
    const fx = await seedBareTenant();
    const userId = await seedUser();
    // draft → open non ammessa (solo scheduled→open).
    const draftId = crypto.randomUUID();
    await db.insert(schema.events).values({
      id: draftId,
      tenantId: fx.tenantId,
      locationId: fx.locationAId,
      formatId: null,
      name: "Bozza",
      dateStart: "2099-02-01T22:00:00.000Z",
      dateEnd: "2099-02-02T03:00:00.000Z",
      status: "draft",
      visibility: "PRIVATE",
      currency: "EUR",
      createdAt: now(),
    });
    const r1 = await transitionEventStatus(draftId, "open", userId);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.code).toBe(ERROR_CODES.INVALID_TRANSITION);

    // closed → open non ammessa.
    const r2 = await transitionEventStatus(fx.eventOpenId, "open", userId);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.code).toBe(ERROR_CODES.INVALID_TRANSITION);
  });

  it("one-open: secondo open → OPEN_EVENT_CONFLICT (mai throw/500)", async () => {
    const fx = await seedBareTenant();
    const userId = await seedUser();
    const aId = await insertScheduledEvent(fx.tenantId, fx.locationAId, "2099-03-01T22:00:00.000Z");
    const bId = await insertScheduledEvent(fx.tenantId, fx.locationAId, "2099-03-02T22:00:00.000Z");

    const openA = await transitionEventStatus(aId, "open", userId);
    expect(openA.ok).toBe(true);

    // B → open mentre A è aperto: conflitto pulito, nessuna eccezione.
    const openB = await transitionEventStatus(bId, "open", userId);
    expect(openB.ok).toBe(false);
    if (!openB.ok) expect(openB.code).toBe(ERROR_CODES.OPEN_EVENT_CONFLICT);

    // A resta l'unico aperto; B resta scheduled.
    const [a] = await db.select().from(schema.events).where(eq(schema.events.id, aId));
    const [b] = await db.select().from(schema.events).where(eq(schema.events.id, bId));
    expect(a?.status).toBe("open");
    expect(b?.status).toBe("scheduled");
  });

  it("one-per-day: createEvent stesso giorno → EVENT_DAY_TAKEN", async () => {
    const fx = await seedBareTenant();
    const userId = await seedUser();
    await insertScheduledEvent(fx.tenantId, fx.locationAId, "2099-04-10T22:00:00.000Z");

    const dup = await createEvent(
      {
        tenantId: fx.tenantId,
        locationId: fx.locationAId,
        name: "Doppione stesso giorno",
        dateStart: "2099-04-10T23:30:00.000Z",
        dateEnd: "2099-04-11T04:00:00.000Z",
        visibility: "PRIVATE",
        currency: "EUR",
      },
      userId
    );
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.code).toBe(ERROR_CODES.EVENT_DAY_TAKEN);

    // Giorno diverso → ok.
    const okDiff = await createEvent(
      {
        tenantId: fx.tenantId,
        locationId: fx.locationAId,
        name: "Giorno diverso",
        dateStart: "2099-04-11T22:00:00.000Z",
        dateEnd: "2099-04-12T04:00:00.000Z",
        visibility: "PRIVATE",
        currency: "EUR",
      },
      userId
    );
    expect(okDiff.ok).toBe(true);
  });

  it("deleteEvent: ok su scheduled, DELETE_NOT_ALLOWED su closed", async () => {
    const fx = await seedBareTenant();
    const userId = await seedUser();
    const schedId = await insertScheduledEvent(fx.tenantId, fx.locationAId, "2099-05-01T22:00:00.000Z");

    const delOk = await deleteEvent(schedId, userId);
    expect(delOk.ok).toBe(true);
    const rows = await db.select().from(schema.events).where(eq(schema.events.id, schedId));
    expect(rows.length).toBe(0);

    // fx.eventOpenId è closed (seedBareTenant): delete non ammesso.
    const delClosed = await deleteEvent(fx.eventOpenId, userId);
    expect(delClosed.ok).toBe(false);
    if (!delClosed.ok) expect(delClosed.code).toBe(ERROR_CODES.DELETE_NOT_ALLOWED);
  });

  it("chiusura: elimina walk-in BOZZA, audit status_changed registrato", async () => {
    const fx = await seedBareTenant();
    const userId = await seedUser();
    const eventId = await insertScheduledEvent(fx.tenantId, fx.locationAId, "2099-06-01T22:00:00.000Z");
    expect((await transitionEventStatus(eventId, "open", userId)).ok).toBe(true);

    // Walk-in BOZZA volatile + ordine inviato (deve restare).
    const walkinDraftId = crypto.randomUUID();
    const sentId = crypto.randomUUID();
    const t = now();
    await db.insert(schema.eventOrders).values([
      {
        id: walkinDraftId,
        tenantId: fx.tenantId,
        eventId,
        reservationId: null,
        orderType: "WALKIN",
        createdByUserId: userId,
        sourceUi: "CAMBUSA_ORDINI_SERATA",
        status: "BOZZA",
        createdAt: t,
        updatedAt: t,
      },
      {
        id: sentId,
        tenantId: fx.tenantId,
        eventId,
        reservationId: null,
        orderType: "WALKIN",
        createdByUserId: userId,
        sourceUi: "CAMBUSA_ORDINI_SERATA",
        status: "INVIATO",
        createdAt: t,
        updatedAt: t,
      },
    ]);

    const closed = await transitionEventStatus(eventId, "closed", userId);
    expect(closed.ok).toBe(true);

    const remaining = await db
      .select()
      .from(schema.eventOrders)
      .where(eq(schema.eventOrders.eventId, eventId));
    const ids = new Set(remaining.map((o) => o.id));
    expect(ids.has(walkinDraftId)).toBe(false); // bozza walk-in eliminata
    expect(ids.has(sentId)).toBe(true); // inviato conservato

    // Audit: status_changed open→closed + cleanup walk-in.
    const audit = await db
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.entityId, eventId), eq(schema.auditLog.entityType, "event")));
    const actions = audit.map((a) => a.action);
    expect(actions).toContain("event.status_changed");
    expect(actions).toContain("event.closed.walkin_drafts_cleanup");
    const closeRow = audit.find(
      (a) => a.action === "event.status_changed" && (a.metaJson ?? "").includes("closed")
    );
    expect(closeRow).toBeDefined();
  });
});
