import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { checkRateLimit, resetRateLimits, clientIpFromHeaders } from "@/lib/rate-limit";

describe("rate-limit (sliding window in-memory)", () => {
  beforeEach(() => {
    resetRateLimits();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ammette fino al limite, poi blocca con retryAfter", () => {
    const opts = { limit: 3, windowMs: 60_000 };
    expect(checkRateLimit("k", opts).allowed).toBe(true);
    expect(checkRateLimit("k", opts).allowed).toBe(true);
    expect(checkRateLimit("k", opts).allowed).toBe(true);

    const blocked = checkRateLimit("k", opts);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) {
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
      expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);
    }
  });

  it("la finestra scorre: dopo windowMs gli hit vecchi non contano", () => {
    const opts = { limit: 2, windowMs: 60_000 };
    expect(checkRateLimit("k", opts).allowed).toBe(true);
    expect(checkRateLimit("k", opts).allowed).toBe(true);
    expect(checkRateLimit("k", opts).allowed).toBe(false);

    vi.advanceTimersByTime(61_000);
    expect(checkRateLimit("k", opts).allowed).toBe(true);
  });

  it("chiavi diverse hanno budget indipendenti", () => {
    const opts = { limit: 1, windowMs: 60_000 };
    expect(checkRateLimit("a", opts).allowed).toBe(true);
    expect(checkRateLimit("a", opts).allowed).toBe(false);
    expect(checkRateLimit("b", opts).allowed).toBe(true);
  });

  it("clientIpFromHeaders: primo IP della x-forwarded-for, fallback x-real-ip, poi unknown", () => {
    expect(
      clientIpFromHeaders(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))
    ).toBe("1.2.3.4");
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "5.6.7.8" }))).toBe("5.6.7.8");
    expect(clientIpFromHeaders(new Headers())).toBe("unknown");
  });
});
