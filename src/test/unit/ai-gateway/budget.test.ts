/**
 * TS-2.1 — Gate di budget: fallback al piano, hard/soft, soglia 80%, costi.
 */
import { describe, it, expect } from "vitest";
import { checkBudget, monthIsoOf } from "@/modules/core/ai/budget";
import { centsToMicros, computeCostMicros, worstCaseCostMicros } from "@/modules/core/ai/pricing";
import type { AiLogSink, TenantAiPolicy } from "@/modules/core/ai/ports";

const sinkWith = (spent: number): AiLogSink => ({
  open: async () => {},
  close: async () => {},
  monthSpendMicros: async () => spent,
  findReplay: async () => null,
});

const policy = (over?: Partial<TenantAiPolicy>): TenantAiPolicy => ({
  aiEnabled: true,
  allowExternalConfidential: false,
  monthlyBudgetCents: null,
  budgetMode: "hard",
  ...over,
});

const NOW = new Date("2026-09-28T12:00:00.000Z");

describe("checkBudget (TS-2.1)", () => {
  it("nessun budget (tenant e piano null) = illimitato", async () => {
    const res = await checkBudget({
      tenantId: "t1",
      policy: policy(),
      planBudgetCents: null,
      worstCaseMicros: 1_000_000_000,
      logSink: sinkWith(999_999_999),
      now: NOW,
    });
    expect(res).toMatchObject({ allowed: true, budgetMicros: null });
  });

  it("senza impostazione tenant vale il limite del piano; hard oltre budget → rifiuto", async () => {
    const res = await checkBudget({
      tenantId: "t1",
      policy: policy(),
      planBudgetCents: 100, // 1 $
      worstCaseMicros: 600,
      logSink: sinkWith(centsToMicros(100)), // già tutto speso
      now: NOW,
    });
    expect(res.allowed).toBe(false);
  });

  it("l'impostazione tenant vince sul piano", async () => {
    const res = await checkBudget({
      tenantId: "t1",
      policy: policy({ monthlyBudgetCents: 10_000 }),
      planBudgetCents: 100,
      worstCaseMicros: 600,
      logSink: sinkWith(centsToMicros(100)),
      now: NOW,
    });
    expect(res.allowed).toBe(true);
  });

  it("soft mode: oltre budget si procede comunque", async () => {
    const res = await checkBudget({
      tenantId: "t1",
      policy: policy({ monthlyBudgetCents: 100, budgetMode: "soft" }),
      planBudgetCents: null,
      worstCaseMicros: 999_999,
      logSink: sinkWith(centsToMicros(100)),
      now: NOW,
    });
    expect(res.allowed).toBe(true);
  });

  it("crossed80 scatta solo attraversando la soglia", async () => {
    const budget = 1000; // cent → 10.000.000 µ$
    const under = await checkBudget({
      tenantId: "t1",
      policy: policy({ monthlyBudgetCents: budget }),
      planBudgetCents: null,
      worstCaseMicros: 100,
      logSink: sinkWith(1_000_000), // 10%
      now: NOW,
    });
    expect(under).toMatchObject({ allowed: true, crossed80: false });

    const crossing = await checkBudget({
      tenantId: "t1",
      policy: policy({ monthlyBudgetCents: budget }),
      planBudgetCents: null,
      worstCaseMicros: 500_000,
      logSink: sinkWith(7_800_000), // 78% → proiezione 83%
      now: NOW,
    });
    expect(crossing).toMatchObject({ allowed: true, crossed80: true });

    const already = await checkBudget({
      tenantId: "t1",
      policy: policy({ monthlyBudgetCents: budget }),
      planBudgetCents: null,
      worstCaseMicros: 100,
      logSink: sinkWith(8_500_000), // già oltre l'80%: niente doppia notifica
      now: NOW,
    });
    expect(already).toMatchObject({ allowed: true, crossed80: false });
  });
});

describe("pricing", () => {
  it("computeCostMicros: USD/MTok = µ$/token, arrotondato per eccesso", () => {
    expect(
      computeCostMicros({ tokensIn: 100, tokensOut: 20 }, { inputPerMTokUsd: 3, outputPerMTokUsd: 15 })
    ).toBe(600);
    expect(
      computeCostMicros(
        { tokensIn: 1000, tokensOut: 0, tokensCacheRead: 1000 },
        { inputPerMTokUsd: 3, outputPerMTokUsd: 15, cacheReadPerMTokUsd: 0.3 }
      )
    ).toBe(3300);
  });

  it("worstCaseCostMicros: testo ≈ bytes/4, immagine ≈ 1600 token, più output pieno", () => {
    const cost = worstCaseCostMicros({
      inputBytes: 4000,
      hasImage: true,
      maxOutputTokens: 500,
      pricing: { inputPerMTokUsd: 3, outputPerMTokUsd: 15 },
    });
    expect(cost).toBe((1000 + 1600) * 3 + 500 * 15);
  });

  it("monthIsoOf produce YYYY-MM", () => {
    expect(monthIsoOf(NOW)).toBe("2026-09");
  });
});
