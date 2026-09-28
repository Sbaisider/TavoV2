/**
 * TS-2.1 — Porte del gateway AI (pronte per l'estrazione in pacchetto, G-23).
 * Solo tipi e interfacce: nessun import server.
 */
import type { AiErrorCode } from "./errors";

export type AiSensitivity = "public" | "confidential" | "restricted";

/** Input di un task: testo e/o immagine (i PDF si rasterizzano lato client). */
export type AiInput = {
  text?: string;
  image?: { bytes: Uint8Array; mimeType: string };
};

export type AiUsage = {
  tokensIn: number;
  tokensOut: number;
  tokensCacheRead?: number;
  tokensCacheWrite?: number;
};

export type ProviderStopReason = "end" | "max_tokens" | "refusal";

export type ProviderSuccess = {
  ok: true;
  text: string;
  usage: AiUsage;
  stopReason: ProviderStopReason;
};

export type ProviderFailure = {
  ok: false;
  code: Extract<AiErrorCode, "PROVIDER_UNAVAILABLE" | "TIMEOUT" | "REFUSED">;
  /** Dettaglio interno per reportError; MAI inoltrato al client. */
  internal?: string;
};

export type ProviderCallArgs = {
  model: string;
  system: string;
  input: AiInput;
  maxOutputTokens: number;
  timeoutMs: number;
  /**
   * Schema zod (v4) dell'output: i provider che supportano gli structured
   * outputs vincolano la generazione allo schema (TS-2.2); il gateway rivalida
   * comunque. Opaco qui per non legare le porte a una versione di zod.
   */
  outputZodSchema?: unknown;
};

/**
 * Contratto minimo che il gateway chiede a uno schema di output: la sola
 * safeParse. Qualunque zod (v3 o v4) lo soddisfa strutturalmente.
 */
export type OutputSchema<T> = {
  safeParse: (
    data: unknown
  ) => { success: true; data: T } | { success: false; error: unknown };
};

/** Adapter di un provider AI. Unico posto dove vivono gli SDK (G-06). */
export interface AiProvider {
  readonly name: string;
  /** true se i dati lasciano l'infrastruttura (policy G-07 sui restricted). */
  readonly external: boolean;
  isConfigured(): boolean;
  run(args: ProviderCallArgs): Promise<ProviderSuccess | ProviderFailure>;
}

export type ModelPricing = {
  /** USD per milione di token (= micro-USD per token). */
  inputPerMTokUsd: number;
  outputPerMTokUsd: number;
  cacheReadPerMTokUsd?: number;
  cacheWritePerMTokUsd?: number;
};

export type ModelEntry = {
  provider: string;
  modelId: string;
  pricing: ModelPricing;
  capabilities: { maxImageBytes?: number; supportsPdf?: boolean };
};

/** Catalogo modelli: chiave logica → provider/model/prezzi (config, mai codice). */
export interface ModelCatalog {
  resolve(logicalKey: string): ModelEntry | null;
}

export type TenantAiPolicy = {
  aiEnabled: boolean;
  allowExternalConfidential: boolean;
  monthlyBudgetCents: number | null;
  budgetMode: "soft" | "hard";
};

export interface TenantAiPolicyStore {
  get(tenantId: string): Promise<TenantAiPolicy>;
}

export type AiLogOpen = {
  id: string;
  tenantId: string;
  userId: string | null;
  module: string;
  task: string;
  promptVersion: number;
  sensitivity: AiSensitivity;
  inputHash: string;
  inputBytes: number;
  requestId: string;
  idempotencyKey: string | null;
};

export type AiLogClose = {
  status: "ok" | "error";
  errorCode?: AiErrorCode;
  provider?: string;
  model?: string;
  usage?: AiUsage;
  costMicros?: number;
  latencyMs: number;
  attempt: number;
  /** Salvato in chiaro SOLO se sensitivity = public; sempre hash. */
  outputJson?: string;
  outputHash?: string;
};

export interface AiLogSink {
  open(row: AiLogOpen): Promise<void>;
  close(id: string, row: AiLogClose): Promise<void>;
  /** Spesa del tenant nel mese ISO `YYYY-MM`, in micro-USD. */
  monthSpendMicros(tenantId: string, monthIso: string): Promise<number>;
  /** Replay idempotente: ultima riga ok con stessa chiave e stesso input. */
  findReplay(
    tenantId: string,
    task: string,
    idempotencyKey: string,
    inputHash: string
  ): Promise<{ outputJson: string | null; id: string } | null>;
}
