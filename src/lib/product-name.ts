/**
 * Normalizzazione del nome prodotto estratto dall'OCR di una bolla.
 *
 * Il `rawName` della bolla contiene spesso volume, pezzi/cartone e parole di
 * formato ("ERISTOFF LT.1", "RED BULL CL.25 X 24 LATTINA"). Questi dati hanno già
 * campi dedicati (Litraggio, × Pezzi) quindi NON devono restare nel nome del
 * prodotto a catalogo. `cleanOcrProductName` toglie quel rumore lasciando il nome
 * "pulito" ("ERISTOFF", "RED BULL ENERGY DRINK").
 */

/** Parole di formato/contenitore da rimuovere se isolate (non parte del brand). */
const FORMAT_WORDS = [
  "lattina",
  "lattine",
  "bottiglia",
  "bottiglie",
  "vetro",
  "pet",
  "brik",
  "tetra",
  "tetrapak",
  "fusto",
  "fustino",
  "can",
  "cans",
];

export function cleanOcrProductName(raw: string): string {
  let s = ` ${raw} `;

  // Volume: "LT.1", "70CL", "0,7 L", "750 ML" (entrambi gli ordini).
  s = s.replace(/\s(?:lt|cl|ml|l)\.?\s*\d+(?:[.,]\d+)?(?=\s|$)/gi, " ");
  s = s.replace(/\s\d+(?:[.,]\d+)?\s*(?:lt|cl|ml|l)(?=\s|$)/gi, " ");

  // Pezzi/cartone: "X 24", "X24", "DA 6", "CONF. 12", "CT 24", "PER 6".
  s = s.replace(/\s(?:x|da|per|conf\.?|ct|cf)\s*\d+(?=\s|$)/gi, " ");

  // Parole di formato isolate.
  const formatRe = new RegExp(`\\s(?:${FORMAT_WORDS.join("|")})(?=\\s|$)`, "gi");
  s = s.replace(formatRe, " ");

  // Pulizia separatori orfani e spazi multipli.
  s = s
    .replace(/\s+/g, " ")
    .replace(/\s*[-–·.,]+\s*$/g, "")
    .replace(/^\s*[-–·.,]+\s*/g, "")
    .trim();

  // Fallback: se per qualche motivo abbiamo svuotato tutto, torna al raw trimmato.
  return s.length > 0 ? s : raw.trim();
}
