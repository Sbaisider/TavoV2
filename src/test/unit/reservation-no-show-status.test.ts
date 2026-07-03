/**
 * Unit — NO_SHOW nel modello prenotazioni: transizioni consentite (state machine) e
 * derivazione operationalMatter (NO_SHOW è non operativo come CANCELLED, rilascia il tavolo).
 */

import { describe, it, expect } from "vitest";
import {
  isReservationStatusTransitionAllowed,
  RESERVATION_BUSINESS_STATUSES,
} from "@/services/reservation-status-machine";
import {
  deriveReservationOperationalMatter,
  venueTableIdHeldByOperationalReservation,
} from "@/services/reservation-operational-policy";

describe("reservation status machine — NO_SHOW", () => {
  it("NO_SHOW è uno stato business", () => {
    expect(RESERVATION_BUSINESS_STATUSES).toContain("NO_SHOW");
  });

  it("RESERVED e SEATED possono andare in NO_SHOW", () => {
    expect(isReservationStatusTransitionAllowed("RESERVED", "NO_SHOW")).toBe(true);
    expect(isReservationStatusTransitionAllowed("SEATED", "NO_SHOW")).toBe(true);
  });

  it("NO_SHOW è terminale: nessuna transizione in uscita", () => {
    expect(isReservationStatusTransitionAllowed("NO_SHOW", "RESERVED")).toBe(false);
    expect(isReservationStatusTransitionAllowed("NO_SHOW", "SEATED")).toBe(false);
    expect(isReservationStatusTransitionAllowed("NO_SHOW", "CANCELLED")).toBe(false);
    expect(isReservationStatusTransitionAllowed("NO_SHOW", "NO_SHOW")).toBe(false);
  });

  it("CANCELLED non può diventare NO_SHOW (terminale)", () => {
    expect(isReservationStatusTransitionAllowed("CANCELLED", "NO_SHOW")).toBe(false);
  });
});

describe("operationalMatter — NO_SHOW", () => {
  it("NO_SHOW valido → matter CANCELLED (non operativo)", () => {
    expect(deriveReservationOperationalMatter("VALID", "NO_SHOW")).toBe("CANCELLED");
  });

  it("NO_SHOW con integrità INVALID → HISTORICAL (incoerenza prevale)", () => {
    expect(deriveReservationOperationalMatter("INVALID", "NO_SHOW")).toBe("HISTORICAL");
  });

  it("un NO_SHOW non tiene il tavolo", () => {
    const matter = deriveReservationOperationalMatter("VALID", "NO_SHOW");
    expect(venueTableIdHeldByOperationalReservation(matter, "NO_SHOW")).toBe(false);
  });

  it("RESERVED valido resta ACTIVE e tiene il tavolo", () => {
    const matter = deriveReservationOperationalMatter("VALID", "RESERVED");
    expect(matter).toBe("ACTIVE");
    expect(venueTableIdHeldByOperationalReservation(matter, "RESERVED")).toBe(true);
  });
});
