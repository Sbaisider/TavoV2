/**
 * TS-2.1 — AI Gateway v0 (G-06, G-07, G-08).
 *
 * Unico punto di contatto con i modelli: nessun modulo chiama un SDK
 * direttamente. Pipeline fissa:
 *   1. kill switch e task registrato (modulo chiamante coerente)
 *   2. validazione input contro i limiti del task
 *   3. apertura del log su ai_requests (input mai in chiaro: hash+bytes)
 *   4. policy: entitlement ai.enabled + modulo, tenant_ai_settings,
 *      sensibilità vs provider (restricted mai esterno; confidential solo
 *      con consenso), rate limit per tenant+task
 *   5. budget mensile (hard → BUDGET_EXCEEDED; 80% → notifica owner)
 *   6. anonimizzazione del testo verso provider esterni
 *   7. catena di modelli dal catalogo, chiamata con timeout, retry sul
 *      modello successivo solo per PROVIDER_UNAVAILABLE
 *   8. validazione zod dell'output e chiusura del log con token/costo/latenza
 *
 * L'output non viene MAI applicato a dati operativi: il chiamante mostra e
 * una persona conferma (G-08, requiresHumanApproval sul task).
 */
import "server-only";
import crypto from "node:crypto";
import { getForTenant } from "@/modules/core/entitlements/entitlements.service";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { reportError } from "@/lib/error-reporter";
import { createNotification } from "@/services/notifications.service";
import { AI_ERROR_CODES, AI_ERROR_MESSAGES, type AiErrorCode } from "./errors";
import type {
  AiInput,
  AiLogSink,
  AiProvider,
  AiSensitivity,
  AiUsage,
  ModelCatalog,
  OutputSchema,
  TenantAiPolicyStore,
} from "./ports";
import { getAiTask } from "./task-registry";
import { checkSensitivityAllowsProvider, anonymizeTextForExternalProvider } from "./policy";
import { computeCostMicros, worstCaseCostMicros } from "./pricing";
import { checkBudget } from "./budget";
import { configModelCatalog } from "./model-catalog";
import { anthropicProvider } from "./providers/anthropic.provider";
import { dbAiLogSink, dbTenantAiPolicyStore, findOwnerUserIds } from "./db.adapters";

export type AiRunArgs<T> = {
  tenantId: string;
  userId: string | null;
  module: string;
  task: string;
  input: AiInput;
  outputSchema: OutputSchema<T>;
  /** Override della sensibilità di default del task (mai verso il basso). */
  sensitivity?: AiSensitivity;
  requestId: string;
  idempotencyKey?: string;
};

export type AiRunOk<T> = {
  ok: true;
  data: T;
  aiRequestId: string;
  provider: string;
  model: string;
  usage: AiUsage;
  costMicros: number;
  /** true se la risposta arriva dal replay idempotente (nessuna chiamata). */
  replayed?: boolean;
};

export type AiRunErr = { ok: false; code: AiErrorCode; message: string; aiRequestId: string | null };
export type AiRunResult<T> = AiRunOk<T> | AiRunErr;

export type AiGatewayDeps = {
  providers: Record<string, AiProvider>;
  catalog: ModelCatalog;
  logSink: AiLogSink;
  policyStore: TenantAiPolicyStore;
  notifyOwners: (tenantId: string, title: string, body: string) => Promise<void>;
  now: () => Date;
};

const SENSITIVITY_RANK: Record<AiSensitivity, number> = { public: 0, confidential: 1, restricted: 2 };

function sha256(data: Uint8Array | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function inputBytesOf(input: AiInput): number {
  return (input.text ? Buffer.byteLength(input.text, "utf8") : 0) + (input.image?.bytes.byteLength ?? 0);
}

function inputHashOf(input: AiInput): string {
  const h = crypto.createHash("sha256");
  if (input.text) h.update(input.text);
  if (input.image) h.update(input.image.bytes);
  return h.digest("hex");
}

export function createAiGateway(deps: AiGatewayDeps) {
  async function run<T>(args: AiRunArgs<T>): Promise<AiRunResult<T>> {
    const fail = (code: AiErrorCode, aiRequestId: string | null = null): AiRunErr => ({
      ok: false,
      code,
      message: AI_ERROR_MESSAGES[code],
      aiRequestId,
    });

    // 1. Kill switch globale + task registrato.
    if (process.env.AI_GATEWAY_DISABLED === "1" || process.env.AI_GATEWAY_DISABLED === "true") {
      return fail(AI_ERROR_CODES.AI_DISABLED);
    }
    const task = getAiTask(args.task);
    if (!task || task.module !== args.module) {
      return fail(AI_ERROR_CODES.TASK_NOT_ALLOWED);
    }

    // Sensibilità effettiva: mai più bassa del default del task.
    const sensitivity: AiSensitivity =
      args.sensitivity && SENSITIVITY_RANK[args.sensitivity] >= SENSITIVITY_RANK[task.defaultSensitivity]
        ? args.sensitivity
        : task.defaultSensitivity;

    // 2. Validazione input contro i limiti del task.
    const hasText = Boolean(args.input.text && args.input.text.length > 0);
    const hasImage = Boolean(args.input.image);
    const kindOk =
      task.input.kind === "text" ? hasText && !hasImage
      : task.input.kind === "image" ? hasImage
      : hasText || hasImage;
    if (!kindOk) return fail(AI_ERROR_CODES.INPUT_INVALID);
    if (task.input.maxTextBytes && args.input.text && Buffer.byteLength(args.input.text, "utf8") > task.input.maxTextBytes) {
      return fail(AI_ERROR_CODES.INPUT_INVALID);
    }
    if (task.input.maxImageBytes && args.input.image && args.input.image.bytes.byteLength > task.input.maxImageBytes) {
      return fail(AI_ERROR_CODES.INPUT_INVALID);
    }

    const inputHash = inputHashOf(args.input);

    // Replay idempotente: stessa chiave + stesso input → riusa l'esito ok
    // (solo se l'output era salvabile, cioè sensitivity public).
    if (args.idempotencyKey) {
      const prev = await deps.logSink.findReplay(args.tenantId, args.task, args.idempotencyKey, inputHash);
      if (prev?.outputJson) {
        const parsed = args.outputSchema.safeParse(JSON.parse(prev.outputJson));
        if (parsed.success) {
          return {
            ok: true,
            data: parsed.data,
            aiRequestId: prev.id,
            provider: "replay",
            model: "replay",
            usage: { tokensIn: 0, tokensOut: 0 },
            costMicros: 0,
            replayed: true,
          };
        }
      }
    }

    // 3. Apertura del log (G-17: se il log non si scrive, la chiamata non parte).
    const aiRequestId = crypto.randomUUID();
    const started = deps.now();
    try {
      await deps.logSink.open({
        id: aiRequestId,
        tenantId: args.tenantId,
        userId: args.userId,
        module: args.module,
        task: args.task,
        promptVersion: task.promptVersion,
        sensitivity,
        inputHash,
        inputBytes: inputBytesOf(args.input),
        requestId: args.requestId,
        idempotencyKey: args.idempotencyKey ?? null,
      });
    } catch (err) {
      await reportError(err, { requestId: args.requestId, route: "ai-gateway", method: args.task });
      return fail(AI_ERROR_CODES.PROVIDER_UNAVAILABLE);
    }

    const close = async (code: AiErrorCode): Promise<AiRunErr> => {
      const latencyMs = deps.now().getTime() - started.getTime();
      try {
        await deps.logSink.close(aiRequestId, { status: "error", errorCode: code, latencyMs, attempt: 1 });
      } catch (err) {
        await reportError(err, { requestId: args.requestId, route: "ai-gateway.close", method: args.task });
      }
      return fail(code, aiRequestId);
    };

    // 4. Policy: entitlement, impostazioni tenant, rate limit.
    const entitlements = await getForTenant(args.tenantId);
    if (!entitlements) return close(AI_ERROR_CODES.AI_DISABLED);
    if (entitlements.tenantStatus === "suspended" || entitlements.tenantStatus === "cancelled") {
      return close(AI_ERROR_CODES.AI_DISABLED);
    }
    if (entitlements.features.get("ai.enabled") !== true) {
      return close(AI_ERROR_CODES.AI_DISABLED);
    }
    if (task.module !== "core" && !entitlements.activeModules.has(task.module)) {
      return close(AI_ERROR_CODES.TASK_NOT_ALLOWED);
    }
    const policy = await deps.policyStore.get(args.tenantId);
    if (!policy.aiEnabled) return close(AI_ERROR_CODES.AI_DISABLED);

    const rl = checkRateLimit(`ai:${args.tenantId}:${args.task}`, RATE_LIMITS.aiPerTenantTask);
    if (!rl.allowed) return close(AI_ERROR_CODES.RATE_LIMITED);

    // 5. Budget (stima worst-case sul primo modello della catena).
    const firstModel = task.modelChain.map((k) => deps.catalog.resolve(k)).find(Boolean);
    if (!firstModel) return close(AI_ERROR_CODES.PROVIDER_UNAVAILABLE);
    const planBudgetCents = entitlements.limits.get("ai.monthly_budget_cents") ?? null;
    const budget = await checkBudget({
      tenantId: args.tenantId,
      policy,
      planBudgetCents,
      worstCaseMicros: worstCaseCostMicros({
        inputBytes: inputBytesOf(args.input),
        hasImage,
        maxOutputTokens: task.maxOutputTokens,
        pricing: firstModel.pricing,
      }),
      logSink: deps.logSink,
      now: deps.now(),
    });
    if (!budget.allowed) return close(AI_ERROR_CODES.BUDGET_EXCEEDED);
    if (budget.crossed80 && budget.budgetMicros !== null) {
      const pct = Math.round((budget.spentMicros / budget.budgetMicros) * 100);
      // Best-effort: la notifica non deve mai bloccare la chiamata.
      deps
        .notifyOwners(
          args.tenantId,
          "Budget AI all'80%",
          `Hai usato circa il ${pct}% del budget AI di questo mese.`
        )
        .catch((err) =>
          reportError(err, { requestId: args.requestId, route: "ai-gateway.notify", method: args.task })
        );
    }

    // 6-7. Catena di modelli: si passa al successivo solo per PROVIDER_UNAVAILABLE.
    let attempt = 0;
    let lastCode: AiErrorCode = AI_ERROR_CODES.PROVIDER_UNAVAILABLE;
    for (const logicalKey of task.modelChain) {
      const entry = deps.catalog.resolve(logicalKey);
      if (!entry) continue;
      const provider = deps.providers[entry.provider];
      if (!provider || !provider.isConfigured()) continue;

      const gate = checkSensitivityAllowsProvider({
        sensitivity,
        providerExternal: provider.external,
        policy,
      });
      if (!gate.allowed) {
        lastCode = gate.code;
        continue; // un eventuale provider locale più avanti nella catena può servire il task
      }

      const input: AiInput =
        provider.external && args.input.text
          ? { ...args.input, text: anonymizeTextForExternalProvider(args.input.text) }
          : args.input;

      attempt += 1;
      const result = await provider.run({
        model: entry.modelId,
        system: task.systemPrompt,
        input,
        maxOutputTokens: task.maxOutputTokens,
        timeoutMs: task.timeoutMs,
        outputZodSchema: args.outputSchema,
      });

      if (!result.ok) {
        if (result.internal) {
          await reportError(new Error(result.internal), {
            requestId: args.requestId,
            route: `ai-gateway.${provider.name}`,
            method: args.task,
          });
        }
        lastCode = result.code;
        if (result.code === AI_ERROR_CODES.PROVIDER_UNAVAILABLE) continue;
        break; // TIMEOUT e REFUSED non si ritentano su un altro modello
      }

      // 8. Esito: stop_reason, parsing e validazione zod, chiusura log.
      const latencyMs = deps.now().getTime() - started.getTime();
      const costMicros = computeCostMicros(result.usage, entry.pricing);
      const closeOkBase = {
        provider: provider.name,
        model: entry.modelId,
        usage: result.usage,
        costMicros,
        latencyMs,
        attempt,
      };

      if (result.stopReason === "max_tokens") {
        await deps.logSink.close(aiRequestId, {
          status: "error",
          errorCode: AI_ERROR_CODES.OUTPUT_TRUNCATED,
          ...closeOkBase,
        });
        return fail(AI_ERROR_CODES.OUTPUT_TRUNCATED, aiRequestId);
      }
      if (result.stopReason === "refusal") {
        await deps.logSink.close(aiRequestId, {
          status: "error",
          errorCode: AI_ERROR_CODES.REFUSED,
          ...closeOkBase,
        });
        return fail(AI_ERROR_CODES.REFUSED, aiRequestId);
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(result.text);
      } catch {
        await deps.logSink.close(aiRequestId, {
          status: "error",
          errorCode: AI_ERROR_CODES.OUTPUT_INVALID,
          ...closeOkBase,
        });
        return fail(AI_ERROR_CODES.OUTPUT_INVALID, aiRequestId);
      }
      const validated = args.outputSchema.safeParse(parsedJson);
      if (!validated.success) {
        await deps.logSink.close(aiRequestId, {
          status: "error",
          errorCode: AI_ERROR_CODES.OUTPUT_INVALID,
          ...closeOkBase,
        });
        return fail(AI_ERROR_CODES.OUTPUT_INVALID, aiRequestId);
      }

      const outputJson = JSON.stringify(validated.data);
      await deps.logSink.close(aiRequestId, {
        status: "ok",
        ...closeOkBase,
        outputJson: sensitivity === "public" ? outputJson : undefined,
        outputHash: sha256(outputJson),
      });

      return {
        ok: true,
        data: validated.data,
        aiRequestId,
        provider: provider.name,
        model: entry.modelId,
        usage: result.usage,
        costMicros,
      };
    }

    return close(lastCode);
  }

  return { run };
}

/** Notifica in-app agli owner del tenant (best-effort, canale push incluso). */
async function notifyOwnersInApp(tenantId: string, title: string, body: string): Promise<void> {
  const owners = await findOwnerUserIds(tenantId);
  for (const userId of owners) {
    createNotification({ userId, type: "ai.budget.warning", title, body, url: "/app" });
  }
}

/** Istanza di default: provider reali, catalogo da config, log su SQLite. */
export const aiGateway = createAiGateway({
  providers: { [anthropicProvider.name]: anthropicProvider },
  catalog: configModelCatalog,
  logSink: dbAiLogSink,
  policyStore: dbTenantAiPolicyStore,
  notifyOwners: notifyOwnersInApp,
  now: () => new Date(),
});
