/**
 * TS-2.2 — Impostazioni AI del tenant: vista per la pagina club e upsert del
 * consenso all'invio di dati confidential a provider esterni (G-07).
 * Il consenso registra sempre chi e quando; la revoca azzera i campi.
 */
import "server-only";
import crypto from "node:crypto";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { eq } from "drizzle-orm";
import * as auditLogRepo from "@/repos/auditLog.repo";
import { getForTenant } from "@/modules/core/entitlements/entitlements.service";
import { dbAiLogSink, dbTenantAiPolicyStore } from "./db.adapters";
import { monthIsoOf } from "./budget";
import { centsToMicros } from "./pricing";

export type TenantAiSettingsView = {
  /** Feature ai.enabled del piano (il gate commerciale). */
  planAiEnabled: boolean;
  /** Interruttore locale del tenant. */
  aiEnabled: boolean;
  allowExternalConfidential: boolean;
  externalConsentAt: string | null;
  /** Budget effettivo in centesimi (tenant se impostato, altrimenti piano); null = illimitato. */
  budgetCents: number | null;
  budgetMode: "soft" | "hard";
  /** Spesa del mese corrente in centesimi (arrotondata per eccesso). */
  spentThisMonthCents: number;
};

export async function getTenantAiSettingsView(tenantId: string): Promise<TenantAiSettingsView> {
  const [entitlements, policy, spentMicros] = await Promise.all([
    getForTenant(tenantId),
    dbTenantAiPolicyStore.get(tenantId),
    dbAiLogSink.monthSpendMicros(tenantId, monthIsoOf(new Date())),
  ]);
  const planBudgetCents = entitlements?.limits.get("ai.monthly_budget_cents") ?? null;
  const rows = await db
    .select({ consentAt: schema.tenantAiSettings.externalConsentAt })
    .from(schema.tenantAiSettings)
    .where(eq(schema.tenantAiSettings.tenantId, tenantId))
    .limit(1);
  return {
    planAiEnabled: entitlements?.features.get("ai.enabled") === true,
    aiEnabled: policy.aiEnabled,
    allowExternalConfidential: policy.allowExternalConfidential,
    externalConsentAt: rows[0]?.consentAt ?? null,
    budgetCents: policy.monthlyBudgetCents ?? planBudgetCents,
    budgetMode: policy.budgetMode,
    spentThisMonthCents: Math.ceil(spentMicros / centsToMicros(1)),
  };
}

/** Upsert del consenso (o della revoca). Solo owner: lo impone la route. */
export async function setExternalConsent(args: {
  tenantId: string;
  userId: string;
  allow: boolean;
}): Promise<void> {
  const now = new Date().toISOString();
  const existing = await db
    .select({ id: schema.tenantAiSettings.id })
    .from(schema.tenantAiSettings)
    .where(eq(schema.tenantAiSettings.tenantId, args.tenantId))
    .limit(1);

  const consentFields = args.allow
    ? { allowExternalConfidential: true, externalConsentAt: now, externalConsentBy: args.userId }
    : { allowExternalConfidential: false, externalConsentAt: null, externalConsentBy: null };

  if (existing[0]) {
    await db
      .update(schema.tenantAiSettings)
      .set({ ...consentFields, updatedAt: now, updatedBy: args.userId })
      .where(eq(schema.tenantAiSettings.id, existing[0].id));
  } else {
    await db.insert(schema.tenantAiSettings).values({
      id: crypto.randomUUID(),
      tenantId: args.tenantId,
      ...consentFields,
      createdAt: now,
      updatedAt: now,
      createdBy: args.userId,
      updatedBy: args.userId,
    });
  }

  await auditLogRepo.recordPlatformEvent({
    tenantId: args.tenantId,
    actorUserId: args.userId,
    action: args.allow ? "ai.consent.granted" : "ai.consent.revoked",
    entityType: "tenant_ai_settings",
    entityId: args.tenantId,
    meta: { allowExternalConfidential: args.allow },
  });
}
