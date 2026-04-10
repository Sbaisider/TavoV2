/**
 * Unit tests: ADR-LIVE-RES-SYNC-001 gating (operational keys in raw PATCH body).
 * Route `live-tables/[venueTableId]` calls `livePatchRequestBodyTriggersReservationSync(body)` before sync.
 */
import { describe, it, expect } from "vitest";
import { livePatchRequestBodyTriggersReservationSync } from "@/lib/live-patch-sync-gate";

describe("livePatchRequestBodyTriggersReservationSync (ADR 5.5-b gating)", () => {
  it("1 — solo geometria: nessun sync (false)", () => {
    expect(
      livePatchRequestBodyTriggersReservationSync({
        eventId: "evt-1",
        mapCanvasX: 10,
        mapCanvasY: 20,
        mapCanvasW: 100,
        mapCanvasH: 80,
        mapCanvasRotation: 0,
      })
    ).toBe(false);
  });

  it("2 — campo operativo: sync consentito (true)", () => {
    expect(
      livePatchRequestBodyTriggersReservationSync({
        eventId: "evt-1",
        peopleCount: 4,
      })
    ).toBe(true);
  });

  it("3 — misto geometria + operativo: sync consentito (true)", () => {
    expect(
      livePatchRequestBodyTriggersReservationSync({
        eventId: "evt-1",
        mapCanvasX: 1,
        peopleCount: 2,
      })
    ).toBe(true);
  });

  it("4 — liveStatus FREE presente nel body: gating true (sync può essere invocato; FREE→CANCELLED resta nel service)", () => {
    expect(
      livePatchRequestBodyTriggersReservationSync({
        eventId: "evt-1",
        liveStatus: "FREE",
      })
    ).toBe(true);
  });

  it("5 — solo eventId / geometria: nessun campo operativo (false)", () => {
    expect(livePatchRequestBodyTriggersReservationSync({ eventId: "evt-1" })).toBe(false);
    expect(livePatchRequestBodyTriggersReservationSync({})).toBe(false);
  });

  it("guestName null esplicito conta come operativo (chiave presente)", () => {
    expect(
      livePatchRequestBodyTriggersReservationSync({
        eventId: "x",
        guestName: null,
      })
    ).toBe(true);
  });

  it("peopleCount 0 con chiave presente è operativo", () => {
    expect(
      livePatchRequestBodyTriggersReservationSync({
        peopleCount: 0,
      })
    ).toBe(true);
  });

  it("rifiuta non-object e array", () => {
    expect(livePatchRequestBodyTriggersReservationSync(null)).toBe(false);
    expect(livePatchRequestBodyTriggersReservationSync(undefined)).toBe(false);
    expect(livePatchRequestBodyTriggersReservationSync([])).toBe(false);
    expect(livePatchRequestBodyTriggersReservationSync("x")).toBe(false);
  });

  it("chiavi ereditate dal prototype non contano", () => {
    const body = Object.create({ liveStatus: "FREE" });
    body.eventId = "e";
    expect(livePatchRequestBodyTriggersReservationSync(body)).toBe(false);
  });
});
