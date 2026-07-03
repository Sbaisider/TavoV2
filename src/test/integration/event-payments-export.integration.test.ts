/**
 * T2 — Riepilogo pagamenti serata + ricevuta prenotazione. Verifica gli aggregati
 * cover (totale/incassato/da incassare, conteggi metodo) e che la ricevuta produca
 * un PDF valido con i dati della prenotazione.
 */

import { describe, it, expect, beforeAll } from "vitest";
import * as reservationsService from "@/services/reservations.service";
import {
  getEventPaymentsSummary,
  getReservationReceipt,
} from "@/services/reservation-payments.service";
import { buildTextPdf, type PdfTextLine } from "@/lib/reports/pdf-builder";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

describe("event payments summary + receipt (integration)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("somma cover/incassato per serata, esclude le CANCELLED", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();

    const r1 = await reservationsService.createReservation(
      fx.tenantId,
      {
        venueTableId: fx.venueTableAId,
        eventId: fx.eventOpenId,
        guestName: "Pagante",
        pax: 2,
        paxPrices: [25, 10],
        paxPaid: [true, false],
        paxPaymentMethods: ["carta", "contanti"],
      },
      null
    );
    expect(r1.ok).toBe(true);

    const r2 = await reservationsService.createReservation(
      fx.tenantId,
      {
        venueTableId: fx.venueTableA2Id,
        eventId: fx.eventOpenId,
        guestName: "Annullata",
        pax: 1,
        paxPrices: [50],
        paxPaid: [true],
        paxPaymentMethods: ["carta"],
      },
      null
    );
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    // annulla r2 → non deve contare nel riepilogo
    const cancelled = await reservationsService.transitionReservationStatus(
      fx.tenantId,
      r2.reservation.id,
      "CANCELLED",
      r2.reservation.updatedAt,
      null
    );
    expect(cancelled.ok).toBe(true);

    const summary = await getEventPaymentsSummary(fx.tenantId, fx.eventOpenId);
    expect(summary).toBeTruthy();
    if (!summary) return;

    expect(summary.totals.reservations).toBe(1); // solo r1
    expect(summary.totals.paxTotal).toBe(2);
    expect(summary.totals.coverTotalCents).toBe(3500);
    expect(summary.totals.coverCollectedCents).toBe(2500);
    expect(summary.totals.coverOutstandingCents).toBe(1000);
    expect(summary.totals.paidCount).toBe(1);
    expect(summary.event.currency).toBe("EUR");

    const row = summary.rows[0]!;
    expect(row.venueTableCode).toBe("T-A");
    expect(row.cartaCount).toBe(1);
    expect(row.contantiCount).toBe(1);
  });

  it("ricevuta: modello cover corretto e PDF valido", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const created = await reservationsService.createReservation(
      fx.tenantId,
      {
        venueTableId: fx.venueTableAId,
        eventId: fx.eventOpenId,
        guestName: "Cliente",
        pax: 2,
        paxPrices: [30, 30],
        paxPaid: [true, true],
        paxPaymentMethods: ["carta", "contanti"],
      },
      null
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const receipt = await getReservationReceipt(fx.tenantId, created.reservation.id);
    expect(receipt).toBeTruthy();
    if (!receipt) return;

    expect(receipt.venueTableCode).toBe("T-A");
    expect(receipt.cover.coverTotalCents).toBe(6000);
    expect(receipt.cover.coverCollectedCents).toBe(6000);
    expect(receipt.cover.fullyPaid).toBe(true);

    const lines: PdfTextLine[] = [
      { text: "Ricevuta pagamento", size: 16, bold: true },
      { text: receipt.event.name, size: 11 },
      { text: `Totale cover: 60,00 €`, size: 11 },
    ];
    const pdf = buildTextPdf(lines);
    expect(pdf.byteLength).toBeGreaterThan(200);
    expect(String.fromCharCode(pdf[0]!, pdf[1]!, pdf[2]!, pdf[3]!)).toBe("%PDF");
  });

  it("serata inesistente → null", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const summary = await getEventPaymentsSummary(fx.tenantId, "non-esiste");
    expect(summary).toBeNull();
  });
});
