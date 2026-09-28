import "server-only";
import { distance } from "fastest-levenshtein";
import type { Product } from "@/db/schema";
import { parseVolumeMl } from "@/lib/volume";

// Re-export per retro-compatibilità: parseVolumeMl viveva qui prima di essere
// estratto in @/lib/volume (condiviso col client OCR). Test e altri importer
// continuano a funzionare via questo modulo.
export { parseVolumeMl };

/**
 * Service di mapping tra righe di bolla estratte da OCR e prodotti del
 * catalogo `products` del tenant.
 *
 * Strategia: combinazione di Levenshtein normalizzato + token-set overlap.
 * Per ogni `rawName` calcola uno score 0-100 contro ogni prodotto e ritorna:
 *   - suggested: il match con score più alto (se ≥ MIN_SCORE_FOR_SUGGESTION)
 *   - alternatives: altri match con score ≥ MIN_SCORE_FOR_ALTERNATIVE
 *
 * Il client UI può decidere come usarli:
 *   - score ≥ AUTO_MATCH_THRESHOLD → pre-seleziona il match nel dropdown
 *   - score < AUTO_MATCH_THRESHOLD → mostra "Crea nuovo prodotto" come default,
 *     con suggerimenti in dropdown come alternative
 */

const MIN_SCORE_FOR_SUGGESTION = 40;
const MIN_SCORE_FOR_ALTERNATIVE = 30;
const AUTO_MATCH_THRESHOLD = 80;

export type ProductMatch = {
  productId: string;
  productName: string;
  productVolumeLabel: string | null;
  /** packSize del prodotto in catalogo (pezzi per cartone), null se singolo. */
  productPackSize: number | null;
  score: number; // 0-100
};

export type LineMatchResult = {
  rawName: string;
  /** Match suggerito (score più alto) o null se nessuno raggiunge la soglia. */
  suggested: ProductMatch | null;
  /** Top-3 alternative ordinate per score decrescente (esclude `suggested`). */
  alternatives: ProductMatch[];
  /** Se true, il client UI dovrebbe pre-selezionare `suggested` nel dropdown. */
  shouldAutoSelect: boolean;
};

/**
 * Per ogni `rawName` calcola il match contro `products` e ritorna i risultati.
 * Complessità: O(N × M) dove N = righe bolla, M = prodotti catalogo.
 * Su volumi tipici (50 righe × 200 prodotti) → 10k comparazioni, trascurabile.
 */
export function matchBollaLines(
  rawNames: string[],
  products: Product[]
): LineMatchResult[] {
  // Normalizziamo i prodotti una sola volta per query.
  const productSignatures = products.map((p) => ({
    product: p,
    normalized: normalize(`${p.name} ${p.volumeLabel ?? ""}`),
    tokens: tokenize(`${p.name} ${p.volumeLabel ?? ""}`),
  }));

  return rawNames.map((rawName) => {
    const normalizedRaw = normalize(rawName);
    const rawTokens = tokenize(rawName);

    // Calcola score contro ogni prodotto, ordina decrescente.
    const scored = productSignatures
      .map(({ product, normalized, tokens }) => ({
        product,
        score: computeScore(normalizedRaw, rawTokens, normalized, tokens),
      }))
      .filter((m) => m.score >= MIN_SCORE_FOR_ALTERNATIVE)
      .sort((a, b) => b.score - a.score);

    const top = scored[0];
    const suggested: ProductMatch | null =
      top && top.score >= MIN_SCORE_FOR_SUGGESTION
        ? toProductMatch(top.product, top.score)
        : null;

    const alternatives: ProductMatch[] = scored
      .slice(suggested ? 1 : 0, suggested ? 4 : 3)
      .map((m) => toProductMatch(m.product, m.score));

    return {
      rawName,
      suggested,
      alternatives,
      shouldAutoSelect: Boolean(suggested && suggested.score >= AUTO_MATCH_THRESHOLD),
    };
  });
}

function toProductMatch(p: Product, score: number): ProductMatch {
  return {
    productId: p.id,
    productName: p.name,
    productVolumeLabel: p.volumeLabel,
    productPackSize: p.packSize ?? null,
    score: Math.round(score),
  };
}

/**
 * Score combinato:
 *   - 60% Levenshtein normalizzato (penalizza differenze di caratteri)
 *   - 40% token-set overlap (premia parole in comune, ignora ordine)
 */
function computeScore(
  normalizedA: string,
  tokensA: Set<string>,
  normalizedB: string,
  tokensB: Set<string>
): number {
  const lev = levenshteinSimilarity(normalizedA, normalizedB);
  const tok = tokenSetSimilarity(tokensA, tokensB);
  return 0.6 * lev + 0.4 * tok;
}

function levenshteinSimilarity(a: string, b: string): number {
  if (a.length === 0 && b.length === 0) return 100;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 100;
  const d = distance(a, b);
  return Math.max(0, 100 * (1 - d / maxLen));
}

function tokenSetSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 100;
  let intersection = 0;
  for (const t of a) if (b.has(t)) intersection++;
  const union = a.size + b.size - intersection;
  if (union === 0) return 0;
  return 100 * (intersection / union); // Jaccard
}

/** Normalizza per Levenshtein: lowercase, no punteggiatura, spazi singoli. */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.]/gu, " ") // tieni lettere/numeri/punti, sostituisci il resto con spazio
    .replace(/\s+/g, " ")
    .trim();
}

/** Tokenizza ignorando le unità di misura comuni che rumoreggiano il match. */
const STOPWORDS = new Set([
  "bt",
  "bottiglia",
  "bottiglie",
  "ct",
  "cassa",
  "casse",
  "kg",
  "l",
  "lt",
  "litro",
  "litri",
  "ml",
  "cl",
  "pz",
  "pezzo",
  "pezzi",
  "conf",
  "confezione",
  "sc",
  "scatola",
  "x",
  "da",
  "di",
  "il",
  "la",
  "lo",
  "e",
  "&",
]);

function tokenize(s: string): Set<string> {
  const tokens = new Set(
    normalize(s)
      .split(" ")
      .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
  );
  // Token volume canonico: "CL.70" e "0,7L" generano entrambi "v700", così il
  // match non crolla sui formati diversi (additivo: può solo aiutare).
  const ml = parseVolumeMl(s);
  if (ml != null) tokens.add(`v${ml}`);
  return tokens;
}
