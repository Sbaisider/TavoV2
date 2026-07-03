/**
 * Parsing/formatting volumi condiviso client + server. Nessuna dipendenza esterna,
 * così è importabile sia nei service Node sia nei componenti client senza gonfiare
 * il bundle.
 *
 * Convenzioni italiane gestite: "CL.70" / "LT.1" (unità-numero) e "70CL" / "0,7L" /
 * "750ML" (numero-unità). 1 CL = 10 ml, 1 L/LT = 1000 ml.
 */

/**
 * Volume della prima quantità riconosciuta in `s`, normalizzato in millilitri.
 * Serve a generare un token canonico così che "CL.70" e "0.7L" combacino, e a
 * mappare il volume OCR sull'opzione litraggio del tenant a prescindere dal formato.
 */
export function parseVolumeMl(s: string): number | null {
  const t = s.toLowerCase().replace(/,/g, ".");
  const toMl = (unit: string, v: number): number => {
    if (unit === "ml") return Math.round(v);
    if (unit === "cl") return Math.round(v * 10);
    return Math.round(v * 1000); // l, lt
  };
  // Unità-poi-numero: "cl.70", "lt.1", "cl 100"
  let m = t.match(/\b(cl|lt|ml|l)\.?\s*(\d+(?:\.\d+)?)\b/);
  if (m) return toMl(m[1]!, parseFloat(m[2]!));
  // Numero-poi-unità: "70cl", "1lt", "0.7l", "750ml"
  m = t.match(/\b(\d+(?:\.\d+)?)\s*(cl|lt|ml|l)\b/);
  if (m) return toMl(m[2]!, parseFloat(m[1]!));
  return null;
}

/**
 * Litraggio leggibile in Litri (convenzione italiana, virgola decimale, niente zeri
 * inutili): 1000→"1 L", 700→"0,7 L", 250→"0,25 L", 330→"0,33 L", 1500→"1,5 L".
 */
export function volumeLabelFromMl(ml: number | null | undefined): string {
  if (ml == null || ml <= 0) return "";
  const liters = ml / 1000;
  const s = liters
    .toFixed(3)
    .replace(/0+$/, "") // togli zeri finali
    .replace(/\.$/, "") // togli punto orfano
    .replace(".", ","); // virgola italiana
  return `${s} L`;
}
