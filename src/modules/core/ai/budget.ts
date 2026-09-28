/**
 * TS-2.1 — Gate di budget mensile per tenant.
 *
 * Budget effettivo: tenant_ai_settings.monthly_budget_cents se presente,
 * altrimenti il limite di piano ai.monthly_budget_cents; null = illimitato.
 * PRIMA della chiamata: spesa del mese + stima del caso peggiore contro il
 * budget → in modalità hard si rifiuta (BUDGET_EXCEEDED), in soft si procede.
 * Al primo superamento dell'80% parte una notifica all'owner.
 */
import type { AiLogSink, TenantAiPolicy } from "./ports";
import { centsToMicros } from "./pricing";

export type BudgetCheck =
  | { allowed: true; spentMicros: number; budgetMicros: number | null; crossed80: boolean }
  | { allowed: false; spentMicros: number; budgetMicros: number };

export function monthIsoOf(date: Date): string {
  return date.toISOString().slice(0, 7);
}

export async function checkBudget(args: {
  tenantId: string;
  policy: TenantAiPolicy;
  planBudgetCents: number | null;
  worstCaseMicros: number;
  logSink: AiLogSink;
  now: Date;
}): Promise<BudgetCheck> {
  const budgetCents = args.policy.monthlyBudgetCents ?? args.planBudgetCents;
  const spentMicros = await args.logSink.monthSpendMicros(args.tenantId, monthIsoOf(args.now));
  if (budgetCents === null) {
    return { allowed: true, spentMicros, budgetMicros: null, crossed80: false };
  }
  const budgetMicros = centsToMicros(budgetCents);
  const projected = spentMicros + args.worstCaseMicros;
  if (projected > budgetMicros && args.policy.budgetMode === "hard") {
    return { allowed: false, spentMicros, budgetMicros };
  }
  const crossed80 = spentMicros < budgetMicros * 0.8 && projected >= budgetMicros * 0.8;
  return { allowed: true, spentMicros, budgetMicros, crossed80 };
}
