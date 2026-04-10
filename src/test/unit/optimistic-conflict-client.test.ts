/**
 * Task 5.6 — parser stale write e messaggi UX (senza dipendere da window nei casi puri).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  getGenericMutationErrorMessage,
  getStaleWriteDomainFromApiPayload,
  isStaleWriteApiPayload,
  parseStructuredApiError,
  readStaleWriteCurrentUpdatedAt,
  STALE_WRITE_USER_MESSAGES,
  tryHandleStaleWriteApiResponse,
  dispatchSerataDataRealign,
} from "@/lib/optimistic-conflict-client";
import {
  LIVE_TABLE_STALE_WRITE_CODE,
  RESERVATION_STALE_WRITE_CODE,
} from "@/lib/optimistic-write-codes";

describe("optimistic-conflict-client", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "window",
      Object.assign(new EventTarget(), {
        dispatchEvent: vi.fn(() => true),
      }) as unknown as Window & typeof globalThis
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("Caso 1: LIVE_TABLE_STALE_WRITE → dominio live e messaggio utente", () => {
    const data = {
      ok: false as const,
      error: {
        code: LIVE_TABLE_STALE_WRITE_CODE,
        message: "backend",
        details: { currentUpdatedAt: "t1" },
      },
    };
    expect(isStaleWriteApiPayload(data)).toBe(true);
    expect(getStaleWriteDomainFromApiPayload(data)).toBe("live");
    expect(readStaleWriteCurrentUpdatedAt(data)).toBe("t1");
    const r = tryHandleStaleWriteApiResponse(data, "ev-1");
    expect(r.handled).toBe(true);
    if (r.handled) expect(r.userMessage).toBe(STALE_WRITE_USER_MESSAGES.live);
    expect(window.dispatchEvent).toHaveBeenCalled();
  });

  it("Caso 2: RESERVATION_STALE_WRITE → dominio reservation", () => {
    const data = {
      ok: false as const,
      error: { code: RESERVATION_STALE_WRITE_CODE, message: "x", details: { currentUpdatedAt: "u2" } },
    };
    expect(getStaleWriteDomainFromApiPayload(data)).toBe("reservation");
    const r = tryHandleStaleWriteApiResponse(data, "ev-2");
    expect(r.handled).toBe(true);
    if (r.handled) expect(r.userMessage).toBe(STALE_WRITE_USER_MESSAGES.reservation);
  });

  it("Caso 3: successo (noOp o applied) → non è stale", () => {
    expect(isStaleWriteApiPayload({ ok: true, data: {} })).toBe(false);
    expect(tryHandleStaleWriteApiResponse({ ok: true, data: { noOp: true } }, "ev").handled).toBe(
      false
    );
  });

  it("Caso 4: errore generico → non handled, fallback messaggio", () => {
    const data = { ok: false as const, error: { code: "OTHER", message: "Specific backend text" } };
    expect(tryHandleStaleWriteApiResponse(data, "ev").handled).toBe(false);
    expect(getGenericMutationErrorMessage(data, "fallback")).toBe("Specific backend text");
  });

  it("parseStructuredApiError rifiuta shape non valida", () => {
    expect(parseStructuredApiError(null)).toBeNull();
    expect(parseStructuredApiError({ message: "only" })).toBeNull();
  });

  it("dispatchSerataDataRealign no-op senza window", () => {
    vi.unstubAllGlobals();
    expect(() => dispatchSerataDataRealign("e")).not.toThrow();
  });
});
