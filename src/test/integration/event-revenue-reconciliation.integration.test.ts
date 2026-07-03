/**
 * T3 — Riconciliazione incassi serata. Cover e consumo (ordini) sono flussi separati,
 * sommati ma non confrontati. Verifica: serata riconciliata quando non c'è cover da
 * incassare né ordini aperti; bloccata altrimenti; e l'azione "marca pagamento completo".
 */

import { describe, it, expect, beforeAll } from "vitest";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as reservationsService from "@/services/reservations.service";
import { reconcileEventRevenue } from "@/services/event-revenue-reconciliation.service";
import {
  getEventPaymentsSummary,
  markReservationCoverFullyPaid,
} from "@/services/reservation-payments.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function insertUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `int-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Int User",
    createdAt: now(),
  });
  return id;
}

async function insertOrder(input: {
  tenantId: string;
  eventId: string;
  reservationId: string;
  userId: string;
  status: "BOZZA" | "INVIATO" | "LETTO" | "TERMINATO" | "ANNULLATO";
  totalCents: number;
}): Promise<void> {
  const t = now();
  await db.insert(schema.eventOrders).values({
    id: crypto.randomUUID(),
    tenantId: input.tenantId,
    eventId: input.eventId,
    reservationId: input.reservationId,
    orderType: "TABLE",
    createdByUserId: input.userId,
    sourceUi: "SERATA_PRENOTAZIONE",
    status: input.status,
    zoneId: null,
    version: 1,
    totalCents: input.totalCents,
    createdAt: t,
    updatedAt: t,
  });
}

describe("event revenue reconciliation (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("serata riconciliata: cover saldato + ordine TERMINATO, incasso = cover + consumo", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await insertUser();

    const r = await reservationsService.createReservation(
      fx.tenantId,
      {
        venueTableId: fx.venueTableAId,
        eventId: fx.eventOpenId,
        pax: 2,
        paxPrices: [20, 20],
        paxPaid: [true, true],
        paxPaymentMethods: ["carta", "contanti"],
      },
      null
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    await insertOrder({
      tenantId: fx.tenantId,
      eventId: fx.eventOpenId,
      reservationId: r.reservation.id,
      userId,
      status: "TERMINATO",
      totalCents: 5000,
    });

    const report = await reconcileEventRevenue(fx.tenantId, fx.eventOpenId);
    expect(report).toBeTruthy();
    if (!report) return;

    expect(report.cover.collectedCents).toBe(4000);
    expect(report.cover.outstandingCents).toBe(0);
    expect(report.cover.fullyPaidReservations).toBe(1);
    expect(report.consumption.revenueDoneCents).toBe(5000);
    expect(report.consumption.openOrders).toBe(0);
    expect(report.serata.incassoCents).toBe(9000); // 4000 cover + 5000 consumo
    expect(report.serata.reconciled).toBe(true);
    expect(report.serata.blockers).toEqual([]);
  });

  it("serata bloccata: cover da incassare + ordine aperto", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await insertUser();

    const r = await reservationsService.createReservation(
      fx.tenantId,
      {
        venueTableId: fx.venueTableAId,
        eventId: fx.eventOpenId,
        pax: 2,
        paxPrices: [20, 20],
        paxPaid: [false, false],
        paxPaymentMethods: ["contanti", "contanti"],
      },
      null
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    await insertOrder({
      tenantId: fx.tenantId,
      eventId: fx.eventOpenId,
      reservationId: r.reservation.id,
      userId,
      status: "BOZZA",
      totalCents: 1500,
    });

    const report = await reconcileEventRevenue(fx.tenantId, fx.eventOpenId);
    if (!report) return;

    expect(report.cover.outstandingCents).toBe(4000);
    expect(report.consumption.openOrders).toBe(1);
    expect(report.consumption.revenueDoneCents).toBe(0);
    expect(report.serata.reconciled).toBe(false);
    expect(report.serata.blockers).toContain("cover_outstanding");
    expect(report.serata.blockers).toContain("open_orders");
  });

  it("marca pagamento completo: paxPaid tutti true, cover saldato", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const r = await reservationsService.createReservation(
      fx.tenantId,
      {
        venueTableId: fx.venueTableAId,
        eventId: fx.eventOpenId,
        pax: 2,
        paxPrices: [20, 20],
        paxPaid: [false, false],
        paxPaymentMethods: ["carta", "carta"],
      },
      null
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    const marked = await markReservationCoverFullyPaid(
      fx.tenantId,
      r.reservation.id,
      r.reservation.updatedAt
    );
    expect(marked.ok).toBe(true);

    const summary = await getEventPaymentsSummary(fx.tenantId, fx.eventOpenId);
    if (!summary) return;
    expect(summary.totals.coverCollectedCents).toBe(4000);
    expect(summary.totals.coverOutstandingCents).toBe(0);
    expect(summary.rows[0]!.fullyPaid).toBe(true);
  });
});
