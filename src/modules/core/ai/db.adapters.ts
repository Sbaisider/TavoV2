/**
 * TS-2.1 — Implementazioni su SQLite delle porte del gateway:
 * AiLogSink → ai_requests (append-only), TenantAiPolicyStore → tenant_ai_settings.
 * Gli errori di scrittura del log NON si ingoiano (G-17): risalgono al gateway,
 * che li inoltra a reportError e chiude la chiamata.
 */
import "server-only";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { and, eq, desc, gte, lt, sql } from "drizzle-orm";
import type { AiLogClose, AiLogOpen, AiLogSink, TenantAiPolicy, TenantAiPolicyStore } from "./ports";

const now = () => new Date().toISOString();

export const dbAiLogSink: AiLogSink = {
  async open(row: AiLogOpen): Promise<void> {
    await db.insert(schema.aiRequests).values({
      id: row.id,
      tenantId: row.tenantId,
      userId: row.userId,
      module: row.module,
      task: row.task,
      promptVersion: row.promptVersion,
      sensitivity: row.sensitivity,
      status: "pending",
      inputHash: row.inputHash,
      inputBytes: row.inputBytes,
      requestId: row.requestId,
      idempotencyKey: row.idempotencyKey,
      createdAt: now(),
      createdBy: row.userId,
    });
  },

  async close(id: string, row: AiLogClose): Promise<void> {
    await db
      .update(schema.aiRequests)
      .set({
        status: row.status,
        errorCode: row.errorCode ?? null,
        provider: row.provider ?? null,
        model: row.model ?? null,
        tokensIn: row.usage?.tokensIn ?? null,
        tokensOut: row.usage?.tokensOut ?? null,
        tokensCacheRead: row.usage?.tokensCacheRead ?? null,
        tokensCacheWrite: row.usage?.tokensCacheWrite ?? null,
        costMicros: row.costMicros ?? null,
        latencyMs: row.latencyMs,
        attempt: row.attempt,
        outputJson: row.outputJson ?? null,
        outputHash: row.outputHash ?? null,
      })
      .where(eq(schema.aiRequests.id, id));
  },

  async monthSpendMicros(tenantId: string, monthIso: string): Promise<number> {
    const from = `${monthIso}-01T00:00:00.000Z`;
    const [year, month] = monthIso.split("-").map(Number);
    const nextMonth = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
    const to = `${nextMonth}-01T00:00:00.000Z`;
    const rows = await db
      .select({ total: sql<number>`COALESCE(SUM(${schema.aiRequests.costMicros}), 0)` })
      .from(schema.aiRequests)
      .where(
        and(
          eq(schema.aiRequests.tenantId, tenantId),
          gte(schema.aiRequests.createdAt, from),
          lt(schema.aiRequests.createdAt, to)
        )
      );
    return rows[0]?.total ?? 0;
  },

  async findReplay(tenantId, task, idempotencyKey, inputHash) {
    const rows = await db
      .select({ id: schema.aiRequests.id, outputJson: schema.aiRequests.outputJson })
      .from(schema.aiRequests)
      .where(
        and(
          eq(schema.aiRequests.tenantId, tenantId),
          eq(schema.aiRequests.task, task),
          eq(schema.aiRequests.idempotencyKey, idempotencyKey),
          eq(schema.aiRequests.inputHash, inputHash),
          eq(schema.aiRequests.status, "ok")
        )
      )
      .orderBy(desc(schema.aiRequests.createdAt))
      .limit(1);
    return rows[0] ?? null;
  },
};

/** Owner attivi del tenant (destinatari della notifica budget 80%). */
export async function findOwnerUserIds(tenantId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: schema.memberships.userId })
    .from(schema.memberships)
    .where(
      and(
        eq(schema.memberships.tenantId, tenantId),
        eq(schema.memberships.role, "owner"),
        sql`${schema.memberships.revokedAt} IS NULL`
      )
    );
  return rows.map((r) => r.userId);
}

export const dbTenantAiPolicyStore: TenantAiPolicyStore = {
  async get(tenantId: string): Promise<TenantAiPolicy> {
    const rows = await db
      .select()
      .from(schema.tenantAiSettings)
      .where(eq(schema.tenantAiSettings.tenantId, tenantId))
      .limit(1);
    const row = rows[0];
    if (!row || row.deletedAt) {
      // Nessuna riga = default: AI accesa (il gate vero è la feature ai.enabled
      // del piano), niente consenso esterno, budget dal piano, modalità hard.
      return { aiEnabled: true, allowExternalConfidential: false, monthlyBudgetCents: null, budgetMode: "hard" };
    }
    return {
      aiEnabled: row.aiEnabled,
      allowExternalConfidential: row.allowExternalConfidential,
      monthlyBudgetCents: row.monthlyBudgetCents,
      budgetMode: row.budgetMode,
    };
  },
};
