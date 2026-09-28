/**
 * TS-2.1 — Catalogo modelli da configurazione (G-06: nessun model ID nel codice).
 * Sorgente: config/ai-models.json, con override completo via env AI_MODELS_CONFIG
 * (stringa JSON con la stessa forma). Validazione zod all'avvio: config rotta =
 * errore esplicito subito, non a metà di una chiamata.
 */
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { ModelCatalog, ModelEntry } from "./ports";

const modelEntrySchema = z.object({
  provider: z.string().min(1),
  modelId: z.string().min(1),
  pricing: z.object({
    inputPerMTokUsd: z.number().nonnegative(),
    outputPerMTokUsd: z.number().nonnegative(),
    cacheReadPerMTokUsd: z.number().nonnegative().optional(),
    cacheWritePerMTokUsd: z.number().nonnegative().optional(),
  }),
  capabilities: z
    .object({
      maxImageBytes: z.number().int().positive().optional(),
      supportsPdf: z.boolean().optional(),
    })
    .default({}),
});

const catalogSchema = z.object({
  $comment: z.string().optional(),
  models: z.record(z.string(), modelEntrySchema),
});

let cached: Map<string, ModelEntry> | null = null;

function loadCatalog(): Map<string, ModelEntry> {
  if (cached) return cached;
  const override = process.env.AI_MODELS_CONFIG;
  const rawText = override && override.trim().length > 0
    ? override
    : fs.readFileSync(path.join(process.cwd(), "config", "ai-models.json"), "utf8");
  const parsed = catalogSchema.parse(JSON.parse(rawText));
  cached = new Map(Object.entries(parsed.models));
  return cached;
}

export const configModelCatalog: ModelCatalog = {
  resolve(logicalKey: string): ModelEntry | null {
    return loadCatalog().get(logicalKey) ?? null;
  },
};

/** Solo per i test: forza la rilettura (es. dopo aver cambiato AI_MODELS_CONFIG). */
export function resetModelCatalogForTest(): void {
  cached = null;
}
