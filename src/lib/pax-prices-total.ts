/**
 * Somma prezzi per pax da `table_reservations.pax_prices_json` (stesso significato di EventTavoli).
 */

export function sumPaxPricesFromReservationJson(
  json: string | null | undefined,
  pax: number
): number | null {
  if (!json || pax <= 0) return null;
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return null;
    let sum = 0;
    for (let i = 0; i < Math.min(pax, arr.length); i++) {
      const v = arr[i];
      const n = typeof v === "number" ? v : Number(v);
      if (Number.isFinite(n) && n > 0) sum += n;
    }
    if (sum <= 0) return null;
    return sum;
  } catch {
    return null;
  }
}

/** Stesso formato usato in lista prenotazioni serata (`Tot. € …`). */
export function formatPaxPricesTotalSummary(json: string | null | undefined, pax: number): string | null {
  const sum = sumPaxPricesFromReservationJson(json, pax);
  if (sum == null) return null;
  return `Tot. € ${sum.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
