/**
 * TS-2.1 — AI Gateway con FakeAiProvider (mai provider reali nei test).
 * Copre i criteri di accettazione: AI_DISABLED, BUDGET_EXCEEDED,
 * PROVIDER_UNAVAILABLE (529), OUTPUT_TRUNCATED, riga ai_requests con costo.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { z } from "zod";
import { createAiGateway, type AiGatewayDeps } from "@/modules/core/ai/gateway";
import { FakeAiProvider } from "@/modules/core/ai/providers/fake.provider";
import { registerAiTask, resetAiTasksForTest } from "@/modules/core/ai/task-registry";
import type { AiLogClose, AiLogOpen, AiLogSink, ModelEntry, TenantAiPolicy } from "@/modules/core/ai/ports";
import { resetRateLimits } from "@/lib/rate-limit";
import type { TenantEntitlements } from "@/modules/core/entitlements/entitlements.service";

vi.mock("@/modules/core/entitlements/entitlements.service", () => ({
  getForTenant: vi.fn(),
}));
vi.mock("@/services/notifications.service", () => ({
  createNotification: vi.fn(() => "notif-id"),
}));
vi.mock("@/lib/error-reporter", () => ({
  reportError: vi.fn(async () => {}),
}));
vi.mock("@/modules/core/ai/db.adapters", () => ({
  dbAiLogSink: {},
  dbTenantAiPolicyStore: {},
  findOwnerUserIds: vi.fn(async () => []),
}));

import { getForTenant } from "@/modules/core/entitlements/entitlements.service";

const OUTPUT_SCHEMA = z.object({ righe: z.array(z.string()) });

class MemoryLogSink implements AiLogSink {
  opened: AiLogOpen[] = [];
  closed: Array<{ id: string } & AiLogClose> = [];
  spendMicros = 0;
  replay: { outputJson: string | null; id: string } | null = null;

  async open(row: AiLogOpen): Promise<void> {
    this.opened.push(row);
  }
  async close(id: string, row: AiLogClose): Promise<void> {
    this.closed.push({ id, ...row });
  }
  async monthSpendMicros(): Promise<number> {
    return this.spendMicros;
  }
  async findReplay(): Promise<{ outputJson: string | null; id: string } | null> {
    return this.replay;
  }
}

function entitled(overrides?: Partial<TenantEntitlements>): TenantEntitlements {
  return {
    tenantId: "t1",
    tenantStatus: "active",
    planCode: "pilot",
    activeModules: new Set(["core", "club"]),
    features: new Map([["ai.enabled", true]]),
    limits: new Map([["ai.monthly_budget_cents", 5000]]),
    ...overrides,
  } as TenantEntitlements;
}

function makeDeps(overrides?: {
  provider?: FakeAiProvider;
  policy?: Partial<TenantAiPolicy>;
  sink?: MemoryLogSink;
  entry?: Partial<ModelEntry>;
}) {
  const provider = overrides?.provider ?? new FakeAiProvider({ name: "anthropic", external: true });
  const sink = overrides?.sink ?? new MemoryLogSink();
  const entry: ModelEntry = {
    provider: provider.name,
    modelId: "modello-di-test",
    pricing: { inputPerMTokUsd: 3, outputPerMTokUsd: 15 },
    capabilities: {},
    ...overrides?.entry,
  };
  const policy: TenantAiPolicy = {
    aiEnabled: true,
    allowExternalConfidential: true,
    monthlyBudgetCents: null,
    budgetMode: "hard",
    ...overrides?.policy,
  };
  const notified: string[] = [];
  const deps: AiGatewayDeps = {
    providers: { [provider.name]: provider },
    catalog: { resolve: (k) => (k === "test.model" ? entry : null) },
    logSink: sink,
    policyStore: { get: async () => policy },
    notifyOwners: async (_t, title) => {
      notified.push(title);
    },
    now: () => new Date("2026-09-28T20:00:00.000Z"),
  };
  return { deps, provider, sink, notified };
}

function registerTestTask(overrides?: Partial<Parameters<typeof registerAiTask>[0]>): void {
  registerAiTask({
    key: "club.test_task",
    module: "club",
    promptVersion: 1,
    systemPrompt: "Rispondi in JSON.",
    defaultSensitivity: "public",
    input: { kind: "text", maxTextBytes: 10_000 },
    maxOutputTokens: 500,
    timeoutMs: 5_000,
    modelChain: ["test.model"],
    requiresHumanApproval: true,
    ...overrides,
  });
}

const baseArgs = {
  tenantId: "t1",
  userId: "u1",
  module: "club",
  task: "club.test_task",
  input: { text: "riga di prova" },
  outputSchema: OUTPUT_SCHEMA,
  requestId: "req-1",
} as const;

beforeEach(() => {
  resetAiTasksForTest();
  resetRateLimits();
  vi.mocked(getForTenant).mockResolvedValue(entitled());
  delete process.env.AI_GATEWAY_DISABLED;
});

describe("AI Gateway (TS-2.1)", () => {
  it("successo: risposta validata, riga di log chiusa ok con costo calcolato", async () => {
    registerTestTask();
    const { deps, sink } = makeDeps();
    const provider = deps.providers.anthropic as FakeAiProvider;
    provider.enqueue({ ok: true, text: JSON.stringify({ righe: ["a"] }), usage: { tokensIn: 100, tokensOut: 20 } });

    const gw = createAiGateway(deps);
    const res = await gw.run(baseArgs);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.righe).toEqual(["a"]);
    expect(res.model).toBe("modello-di-test");
    // 100 token in × 3 µ$ + 20 token out × 15 µ$ = 600 µ$.
    expect(res.costMicros).toBe(600);
    expect(sink.opened).toHaveLength(1);
    expect(sink.opened[0].inputHash).toMatch(/^[0-9a-f]{64}$/);
    expect(sink.closed).toHaveLength(1);
    expect(sink.closed[0].status).toBe("ok");
    expect(sink.closed[0].costMicros).toBe(600);
    expect(sink.closed[0].outputJson).toBe(JSON.stringify({ righe: ["a"] }));
  });

  it("tenant con AI disattivata (feature ai.enabled) → AI_DISABLED", async () => {
    registerTestTask();
    vi.mocked(getForTenant).mockResolvedValue(entitled({ features: new Map([["ai.enabled", false]]) }));
    const { deps, sink } = makeDeps();
    const res = await createAiGateway(deps).run(baseArgs);
    expect(res).toMatchObject({ ok: false, code: "AI_DISABLED" });
    expect(sink.closed[0]).toMatchObject({ status: "error", errorCode: "AI_DISABLED" });
  });

  it("kill switch AI_GATEWAY_DISABLED → AI_DISABLED prima di qualunque log", async () => {
    registerTestTask();
    process.env.AI_GATEWAY_DISABLED = "1";
    const { deps, sink } = makeDeps();
    const res = await createAiGateway(deps).run(baseArgs);
    expect(res).toMatchObject({ ok: false, code: "AI_DISABLED" });
    expect(sink.opened).toHaveLength(0);
  });

  it("task non registrato o modulo sbagliato → TASK_NOT_ALLOWED", async () => {
    registerTestTask();
    const { deps } = makeDeps();
    const gw = createAiGateway(deps);
    expect(await gw.run({ ...baseArgs, task: "club.inesistente" })).toMatchObject({ ok: false, code: "TASK_NOT_ALLOWED" });
    expect(await gw.run({ ...baseArgs, module: "core" })).toMatchObject({ ok: false, code: "TASK_NOT_ALLOWED" });
  });

  it("budget hard superato → BUDGET_EXCEEDED, nessuna chiamata al provider", async () => {
    registerTestTask();
    const sink = new MemoryLogSink();
    sink.spendMicros = 50_000_000; // 5.000 cent = 50 $ già spesi
    const { deps, provider } = makeDeps({ sink, policy: { monthlyBudgetCents: 5000 } });
    const res = await createAiGateway(deps).run(baseArgs);
    expect(res).toMatchObject({ ok: false, code: "BUDGET_EXCEEDED" });
    expect(provider.calls).toHaveLength(0);
  });

  it("budget soft superato → si procede; attraversando l'80% parte la notifica owner", async () => {
    registerTestTask();
    const sink = new MemoryLogSink();
    // Budget 1 $ = 1.000.000 µ$; spesi 795.000 (79,5%), la proiezione supera l'80%.
    sink.spendMicros = 795_000;
    const { deps, notified } = makeDeps({ sink, policy: { monthlyBudgetCents: 100, budgetMode: "soft" } });
    const provider = deps.providers.anthropic as FakeAiProvider;
    provider.enqueue({ ok: true, text: JSON.stringify({ righe: [] }) });
    const res = await createAiGateway(deps).run(baseArgs);
    expect(res.ok).toBe(true);
    expect(notified).toContain("Budget AI all'80%");
  });

  it("errore 529 del provider → PROVIDER_UNAVAILABLE", async () => {
    registerTestTask();
    const { deps, sink } = makeDeps();
    const provider = deps.providers.anthropic as FakeAiProvider;
    provider.enqueue({ ok: false, code: "PROVIDER_UNAVAILABLE", internal: "529 overloaded" });
    const res = await createAiGateway(deps).run(baseArgs);
    expect(res).toMatchObject({ ok: false, code: "PROVIDER_UNAVAILABLE" });
    expect(sink.closed[0]).toMatchObject({ status: "error", errorCode: "PROVIDER_UNAVAILABLE" });
  });

  it("stop_reason max_tokens → OUTPUT_TRUNCATED con usage e costo registrati", async () => {
    registerTestTask();
    const { deps, sink } = makeDeps();
    const provider = deps.providers.anthropic as FakeAiProvider;
    provider.enqueue({ ok: true, text: "{\"righe\":[", stopReason: "max_tokens", usage: { tokensIn: 50, tokensOut: 500 } });
    const res = await createAiGateway(deps).run(baseArgs);
    expect(res).toMatchObject({ ok: false, code: "OUTPUT_TRUNCATED" });
    expect(sink.closed[0]).toMatchObject({ errorCode: "OUTPUT_TRUNCATED", costMicros: 50 * 3 + 500 * 15 });
  });

  it("output non conforme allo schema → OUTPUT_INVALID", async () => {
    registerTestTask();
    const { deps } = makeDeps();
    (deps.providers.anthropic as FakeAiProvider).enqueue({ ok: true, text: JSON.stringify({ sbagliato: 1 }) });
    const res = await createAiGateway(deps).run(baseArgs);
    expect(res).toMatchObject({ ok: false, code: "OUTPUT_INVALID" });
  });

  it("restricted verso provider solo esterno → PROVIDER_UNAVAILABLE senza chiamate (G-07)", async () => {
    registerTestTask({ defaultSensitivity: "restricted" });
    const { deps, provider } = makeDeps();
    const res = await createAiGateway(deps).run(baseArgs);
    expect(res).toMatchObject({ ok: false, code: "PROVIDER_UNAVAILABLE" });
    expect(provider.calls).toHaveLength(0);
  });

  it("confidential senza consenso → AI_CONSENT_REQUIRED; con consenso il testo è anonimizzato", async () => {
    registerTestTask({ defaultSensitivity: "confidential" });
    const noConsent = makeDeps({ policy: { allowExternalConfidential: false } });
    expect(await createAiGateway(noConsent.deps).run(baseArgs)).toMatchObject({
      ok: false,
      code: "AI_CONSENT_REQUIRED",
    });

    const withConsent = makeDeps({ policy: { allowExternalConfidential: true } });
    const provider = withConsent.deps.providers.anthropic as FakeAiProvider;
    provider.enqueue({ ok: true, text: JSON.stringify({ righe: [] }) });
    const res = await createAiGateway(withConsent.deps).run({
      ...baseArgs,
      input: { text: "contatta mario.rossi@example.com o +39 333 1234567" },
    });
    expect(res.ok).toBe(true);
    expect(provider.calls[0].input.text).toBe("contatta [EMAIL] o [TEL]");
  });

  it("replay idempotente: stessa chiave e stesso input → esito riusato, zero chiamate", async () => {
    registerTestTask();
    const sink = new MemoryLogSink();
    sink.replay = { id: "prev-1", outputJson: JSON.stringify({ righe: ["cache"] }) };
    const { deps, provider } = makeDeps({ sink });
    const res = await createAiGateway(deps).run({ ...baseArgs, idempotencyKey: "k1" });
    expect(res).toMatchObject({ ok: true, replayed: true, aiRequestId: "prev-1", costMicros: 0 });
    expect(provider.calls).toHaveLength(0);
    expect(sink.opened).toHaveLength(0);
  });

  it("oltre il rate limit per tenant+task → RATE_LIMITED", async () => {
    registerTestTask();
    const { deps } = makeDeps();
    const provider = deps.providers.anthropic as FakeAiProvider;
    const gw = createAiGateway(deps);
    for (let i = 0; i < 20; i++) {
      provider.enqueue({ ok: true, text: JSON.stringify({ righe: [] }) });
      const r = await gw.run(baseArgs);
      expect(r.ok).toBe(true);
    }
    const res = await gw.run(baseArgs);
    expect(res).toMatchObject({ ok: false, code: "RATE_LIMITED" });
  });

  it("input fuori dai limiti del task → INPUT_INVALID", async () => {
    registerTestTask({ input: { kind: "text", maxTextBytes: 10 } });
    const { deps } = makeDeps();
    const res = await createAiGateway(deps).run({ ...baseArgs, input: { text: "x".repeat(100) } });
    expect(res).toMatchObject({ ok: false, code: "INPUT_INVALID" });
  });
});
