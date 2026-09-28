/**
 * TS-2.1 — Costi in micro-dollari (interi: niente float sui soldi).
 * USD per milione di token equivale a micro-USD per token, quindi:
 * costMicros = tokens × prezzoUsdPerMTok.
 */
import type { AiUsage, ModelPricing } from "./ports";

export function computeCostMicros(usage: AiUsage, pricing: ModelPricing): number {
  const cacheRead = (usage.tokensCacheRead ?? 0) * (pricing.cacheReadPerMTokUsd ?? pricing.inputPerMTokUsd * 0.1);
  const cacheWrite = (usage.tokensCacheWrite ?? 0) * (pricing.cacheWritePerMTokUsd ?? pricing.inputPerMTokUsd * 1.25);
  return Math.ceil(
    usage.tokensIn * pricing.inputPerMTokUsd +
      usage.tokensOut * pricing.outputPerMTokUsd +
      cacheRead +
      cacheWrite
  );
}

/**
 * Stima del caso peggiore PRIMA della chiamata (per il gate di budget):
 * input stimato dai byte (≈ 4 byte/token per il testo, ~1600 token per
 * un'immagine media) + output al massimo consentito dal task.
 */
export function worstCaseCostMicros(args: {
  inputBytes: number;
  hasImage: boolean;
  maxOutputTokens: number;
  pricing: ModelPricing;
}): number {
  const textTokens = Math.ceil(args.inputBytes / 4);
  const imageTokens = args.hasImage ? 1600 : 0;
  return Math.ceil(
    (textTokens + imageTokens) * args.pricing.inputPerMTokUsd +
      args.maxOutputTokens * args.pricing.outputPerMTokUsd
  );
}

/** Centesimi di euro/dollaro → micro-USD (1 cent = 10.000 µ$). */
export function centsToMicros(cents: number): number {
  return cents * 10_000;
}
