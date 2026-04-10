import { describe, it, expect } from "vitest";
import { CambusaOrdersErrorCode } from "@/lib/cambusa/error-codes";

describe("Fase 0 — codici canonici", () => {
  it("i valori sono UPPER_SNAKE_CASE e stabili", () => {
    const values = Object.values(CambusaOrdersErrorCode);
    for (const v of values) {
      expect(v).toMatch(/^[A-Z][A-Z0-9_]*$/);
    }
    expect(new Set(values).size).toBe(values.length);
  });

  it("copre le famiglie minime richieste", () => {
    expect(CambusaOrdersErrorCode.INVALID_PAYLOAD).toBe("INVALID_PAYLOAD");
    expect(CambusaOrdersErrorCode.UNAUTHORIZED).toBe("UNAUTHORIZED");
    expect(CambusaOrdersErrorCode.ORDER_NOT_FOUND).toBe("ORDER_NOT_FOUND");
    expect(CambusaOrdersErrorCode.DRAFT_LOCK_HELD_BY_OTHER).toBe("DRAFT_LOCK_HELD_BY_OTHER");
    expect(CambusaOrdersErrorCode.BUDGET_INSUFFICIENT).toBe("BUDGET_INSUFFICIENT");
    expect(CambusaOrdersErrorCode.INTERNAL_ERROR).toBe("INTERNAL_ERROR");
  });
});
