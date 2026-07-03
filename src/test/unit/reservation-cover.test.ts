import { describe, it, expect } from "vitest";
import { computeReservationCover } from "@/services/reservation-payments.service";

const base = { id: "r1", guestName: "Mario", status: "RESERVED" as const };

describe("computeReservationCover (T2/T3 cover math)", () => {
  it("converte EUR→centesimi e somma totali/incassato", () => {
    const c = computeReservationCover({
      ...base,
      pax: 2,
      paxPricesJson: JSON.stringify([25, 10.5]),
      paxPaidJson: JSON.stringify([true, false]),
      paxPaymentJson: JSON.stringify(["carta", "contanti"]),
    });
    expect(c.coverTotalCents).toBe(3550);
    expect(c.coverCollectedCents).toBe(2500);
    expect(c.coverOutstandingCents).toBe(1050);
    expect(c.paidCount).toBe(1);
    expect(c.cartaCount).toBe(1);
    expect(c.contantiCount).toBe(1);
    expect(c.fullyPaid).toBe(false);
    // pax[1] ha prezzo 10,50 € ma non è incassato → anomalia attesa
    expect(c.anomalies).toEqual([{ code: "UNPAID_WITH_PRICE", paxIndex: 1, priceCents: 1050 }]);
  });

  it("fullyPaid quando c'è qualcosa da incassare ed è tutto incassato", () => {
    const c = computeReservationCover({
      ...base,
      pax: 1,
      paxPricesJson: JSON.stringify([20]),
      paxPaidJson: JSON.stringify([true]),
      paxPaymentJson: JSON.stringify(["carta"]),
    });
    expect(c.fullyPaid).toBe(true);
    expect(c.coverOutstandingCents).toBe(0);
  });

  it("anomalia: pagato con prezzo 0", () => {
    const c = computeReservationCover({
      ...base,
      pax: 1,
      paxPricesJson: JSON.stringify([0]),
      paxPaidJson: JSON.stringify([true]),
      paxPaymentJson: JSON.stringify(["contanti"]),
    });
    expect(c.anomalies.some((a) => a.code === "PAID_WITH_ZERO_PRICE")).toBe(true);
    expect(c.fullyPaid).toBe(false); // totale 0 → niente da incassare
  });

  it("anomalia: non pagato con prezzo > 0", () => {
    const c = computeReservationCover({
      ...base,
      pax: 1,
      paxPricesJson: JSON.stringify([15]),
      paxPaidJson: JSON.stringify([false]),
      paxPaymentJson: JSON.stringify(["carta"]),
    });
    expect(c.anomalies.some((a) => a.code === "UNPAID_WITH_PRICE")).toBe(true);
  });

  it("anomalia: lunghezza array ≠ pax", () => {
    const c = computeReservationCover({
      ...base,
      pax: 2,
      paxPricesJson: JSON.stringify([10]), // len 1 ≠ pax 2
      paxPaidJson: JSON.stringify([true, true]),
      paxPaymentJson: JSON.stringify(["carta", "carta"]),
    });
    expect(
      c.anomalies.some((a) => a.code === "ARRAY_LENGTH_MISMATCH" && a.field === "paxPricesJson")
    ).toBe(true);
  });

  it("pax 0 → cover vuota", () => {
    const c = computeReservationCover({
      ...base,
      pax: 0,
      paxPricesJson: null,
      paxPaidJson: null,
      paxPaymentJson: null,
    });
    expect(c.lines).toEqual([]);
    expect(c.coverTotalCents).toBe(0);
    expect(c.fullyPaid).toBe(false);
    expect(c.anomalies).toEqual([]);
  });
});
