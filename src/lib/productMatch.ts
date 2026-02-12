// src/lib/productMatch.ts
/**
 * Normalizzazione nome prodotto e match per OCR/import.
 * Usato da typeahead e da OCR parse (candidates).
 */

export function normalizeProductName(name: string): string {
  if (!name || typeof name !== "string") return "";
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type ParseLineQtyResult = {
  qty: number;
  unitGuess?: "bottle" | "pcs" | "kg";
  volumeMl?: number;
};

/**
 * Estrae quantità (e opzionale unità/volume) da una riga raw (es. "2 vodka 70cl", "6x birra").
 */
export function parseLineQty(raw: string): ParseLineQtyResult {
  const s = raw.trim();
  const result: ParseLineQtyResult = { qty: 1 };

  // Numero iniziale: "12 vodka" o "6x birra"
  const leadNum = s.match(/^(\d+)\s*x?\s*/i);
  if (leadNum) {
    result.qty = Math.max(1, parseInt(leadNum[1], 10));
  }

  // Cerca pattern volume: 70cl, 70 cl, 1L, 750ml
  const volMatch = s.match(/(\d+)\s*(cl|ml|l)\s*$/i) || s.match(/(\d+)\s*(cl|ml|l)\b/i);
  if (volMatch) {
    const n = parseInt(volMatch[1], 10);
    const u = (volMatch[2] || "").toLowerCase();
    if (u === "l") result.volumeMl = n * 1000;
    else if (u === "cl") result.volumeMl = n * 10;
    else result.volumeMl = n;
    result.unitGuess = "bottle";
  }

  if (!result.unitGuess) {
    if (/\b(bottigl|bottle|btl)\b/i.test(s)) result.unitGuess = "bottle";
    else if (/\b(kg|chilo)\b/i.test(s)) result.unitGuess = "kg";
    else result.unitGuess = "pcs";
  }

  return result;
}

export type MatchCandidate = {
  productId: string;
  name: string;
  score: number;
};

/**
 * Ritorna prodotti ordinati per score di match (normalizedName).
 * query e products[].name vengono normalizzati; score in [0,1].
 */
export function matchCandidates(
  query: string,
  products: { id: string; name: string }[]
): MatchCandidate[] {
  const nq = normalizeProductName(query);
  if (!nq) return products.slice(0, 10).map((p) => ({ productId: p.id, name: p.name, score: 0 }));

  const scored = products.map((p) => {
    const np = normalizeProductName(p.name);
    let score = 0;
    if (np === nq) score = 1;
    else if (np.startsWith(nq) || nq.startsWith(np)) score = 0.8 + Math.min(0.2, nq.length / 20);
    else if (np.includes(nq)) score = 0.5 + (nq.length / np.length) * 0.3;
    else {
      const qWords = nq.split(/\s+/).filter(Boolean);
      const matchWords = qWords.filter((w) => np.includes(w));
      if (matchWords.length) score = (matchWords.length / qWords.length) * 0.6;
    }
    return { productId: p.id, name: p.name, score };
  });

  return scored
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 15);
}
