import { describe, it, expect } from "vitest";
import { EVENT_RULES, noShowDeadlineIso, isPastNoShowDeadline } from "@/lib/events/rules";

describe("no-show deadline rules (T1)", () => {
  const start = "2026-06-15T22:00:00.000Z";

  it("deadline = date_start + grace minutes", () => {
    const expected = new Date(
      Date.parse(start) + EVENT_RULES.noShowGraceMinutes * 60_000
    ).toISOString();
    expect(noShowDeadlineIso(start)).toBe(expected);
  });

  it("date invalida → deadline null e mai scaduta", () => {
    expect(noShowDeadlineIso("not-a-date")).toBeNull();
    expect(isPastNoShowDeadline("not-a-date", "2026-06-15T23:59:00.000Z")).toBe(false);
  });

  it("prima della deadline → false", () => {
    // +60 minuti, sotto i 90 di grace
    expect(isPastNoShowDeadline(start, "2026-06-15T23:00:00.000Z")).toBe(false);
  });

  it("dopo la deadline → true", () => {
    // +120 minuti, oltre i 90 di grace
    expect(isPastNoShowDeadline(start, "2026-06-16T00:00:00.000Z")).toBe(true);
  });

  it("esattamente alla deadline → true (>=)", () => {
    const at = noShowDeadlineIso(start)!;
    expect(isPastNoShowDeadline(start, at)).toBe(true);
  });
});
