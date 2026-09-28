/**
 * TS-2.1 — Registro dei task AI (G-06): ogni caso d'uso è un task registrato
 * con prompt versionato, sensibilità di default, limiti, timeout e catena di
 * modelli per chiavi logiche. I task concreti vivono in src/modules/core/ai/tasks/
 * (il primo, inventory.ddt_extract, arriva con TS-2.2).
 */
import type { ModuleKey } from "@/modules/core/entitlements/registry";
import type { AiSensitivity } from "./ports";

export type AiTaskDefinition = {
  /** Chiave `modulo.nome`, es. `inventory.ddt_extract`. */
  key: string;
  /** Modulo proprietario: il gateway pretende che il chiamante coincida. */
  module: ModuleKey;
  promptVersion: number;
  systemPrompt: string;
  defaultSensitivity: AiSensitivity;
  input: {
    kind: "text" | "image" | "text_or_image";
    maxTextBytes?: number;
    maxImageBytes?: number;
  };
  maxOutputTokens: number;
  timeoutMs: number;
  /** Catena di chiavi logiche del catalogo modelli, in ordine di preferenza. */
  modelChain: readonly string[];
  /** true = l'output non si applica mai da solo: serve conferma umana (G-08). */
  requiresHumanApproval: boolean;
};

const tasks = new Map<string, AiTaskDefinition>();

export function registerAiTask(def: AiTaskDefinition): void {
  if (tasks.has(def.key)) {
    throw new Error(`Task AI già registrato: ${def.key}`);
  }
  tasks.set(def.key, def);
}

export function getAiTask(key: string): AiTaskDefinition | null {
  return tasks.get(key) ?? null;
}

export function listAiTasks(): AiTaskDefinition[] {
  return [...tasks.values()];
}

/** Solo per i test: azzera il registro. */
export function resetAiTasksForTest(): void {
  tasks.clear();
}
