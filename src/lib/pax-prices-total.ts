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

/**
 * Array per-pax dei prezzi (EUR) lungo `pax`, clampato/normalizzato (valori non
 * finiti o negativi → 0). Diverso da {@link sumPaxPricesFromReservationJson}, che
 * scarta i prezzi 0: qui ogni indice è preservato per allinearsi a `paxPaidJson`.
 */
export function parsePaxPricesArrayFromJson(
  json: string | null | undefined,
  pax: number
): number[] {
  if (pax <= 0) return [];
  if (!json?.trim()) return Array.from({ length: pax }, () => 0);
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return Array.from({ length: pax }, () => 0);
    const out: number[] = [];
    for (let i = 0; i < pax; i++) {
      const v = arr[i];
      const n = typeof v === "number" ? v : Number(v);
      out.push(Number.isFinite(n) && n > 0 ? n : 0);
    }
    return out;
  } catch {
    return Array.from({ length: pax }, () => 0);
  }
}

/** Lunghezza dell'array JSON persistito, o null se il valore non è un array valido. */
export function paxJsonArrayLength(json: string | null | undefined): number | null {
  if (!json?.trim()) return null;
  try {
    const arr = JSON.parse(json) as unknown;
    return Array.isArray(arr) ? arr.length : null;
  } catch {
    return null;
  }
}

/** EUR (float, 2 decimali) → centesimi interi. Canonico per i report incassi. */
export function eurToCents(eur: number): number {
  return Math.round(eur * 100);
}
