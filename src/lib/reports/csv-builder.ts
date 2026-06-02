/**
 * CSV builder leggero. Step 19 (2026-06-01).
 *
 * Convenzioni Excel-friendly per locale italiano:
 *  - Separatore di colonna: punto e virgola (`;`). Excel italiano lo riconosce
 *    automaticamente quando apre un .csv (con separatore virgola apre tutto in
 *    una sola colonna).
 *  - End of line: CRLF (`\r\n`) per massima compatibilità Windows/Excel.
 *  - BOM UTF-8 (`﻿`) all'inizio per assicurare che Excel riconosca l'encoding
 *    e renderizzi correttamente accentate (à, è, ì, ò, ù).
 *  - Quoting: stringa wrappata in `"` se contiene `;`, `"`, `\n` o `\r`. Le `"`
 *    interne sono doppiate (`""`).
 *
 * Niente dipendenze esterne (papaparse, csv-stringify): leggero a sufficienza
 * per i nostri use case (report < 5k righe).
 */

const SEPARATOR = ";";
const EOL = "\r\n";
const BOM = "﻿";

export type CsvValue = string | number | boolean | null | undefined;

function escape(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  let s = typeof value === "string" ? value : String(value);
  if (s.includes('"') || s.includes(SEPARATOR) || s.includes("\n") || s.includes("\r")) {
    s = `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Costruisce il body CSV completo (con BOM) dato un array di header e un array
 * di righe (ognuna è un array di valori, nello stesso ordine degli header).
 */
export function toCsv(headers: string[], rows: CsvValue[][]): string {
  const lines: string[] = [];
  lines.push(headers.map(escape).join(SEPARATOR));
  for (const row of rows) {
    lines.push(row.map(escape).join(SEPARATOR));
  }
  return BOM + lines.join(EOL) + EOL;
}

/**
 * Formatta un valore in centesimi come stringa decimale italiana (virgola).
 * Es: 12345 → "123,45". Usato per le colonne "Euro" del CSV (Excel italiano
 * interpreta la virgola come separatore decimale).
 */
export function formatCentsForCsv(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const intPart = Math.floor(abs / 100);
  const decPart = (abs % 100).toString().padStart(2, "0");
  return `${sign}${intPart},${decPart}`;
}

/**
 * Helper per Content-Disposition. Sanifica il filename rimuovendo caratteri
 * problematici e accentate (per evitare quoting complicato sugli header HTTP).
 */
export function sanitizeFilename(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9_\-\.]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 120);
}
