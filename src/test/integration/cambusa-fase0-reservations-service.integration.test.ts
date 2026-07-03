/**
 * Collegamento leggero dominio reale (prenotazioni) ↔ mapper status per codici service.
 */
import { describe, it, expect, beforeAll } from "vitest";
import * as reservationsService from "@/services/reservations.service";
import { getHttpStatusForAppErrorCode } from "@/lib/cambusa/http-status-for-code";

describe("Fase 0 — integrazione leggera service prenotazioni + mapper", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error(
        "Expected DATABASE_URL from vitest-setup (clone → tavo-reservations-integration.db)."
      );
    }
  });

  it("deleteReservation su id inesistente → RESERVATION_NOT_FOUND e mapper 404", async () => {
    const result = await reservationsService.deleteReservation("tenant-nonexistent-xx", "res-nonexistent-xx", "audit-actor-test");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe(reservationsService.RESERVATION_NOT_FOUND_CODE);
      expect(getHttpStatusForAppErrorCode(result.code)).toBe(404);
    }
  });
});
