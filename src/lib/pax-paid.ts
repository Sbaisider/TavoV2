/**
 * JSON: array di lunghezza `pax`, boolean per ogni pax (`table_reservations.pax_paid_json`).
 */

export function parsePaxPaidFromJson(json: string | null | undefined, pax: number): boolean[] {
  if (pax <= 0) return [];
  if (!json?.trim()) return Array.from({ length: pax }, () => false);
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return Array.from({ length: pax }, () => false);
    const out: boolean[] = [];
    for (let i = 0; i < pax; i++) {
      out.push(Boolean(arr[i]));
    }
    return out;
  } catch {
    return Array.from({ length: pax }, () => false);
  }
}

export function countPaxPaidInFlags(flags: boolean[]): number {
  return flags.reduce((n, v) => n + (v ? 1 : 0), 0);
}

/** Conteggio pagati da JSON persistito (clamp alla lunghezza `pax`). */
export function countPaxPaidFromJson(json: string | null | undefined, pax: number): number {
  if (pax <= 0) return 0;
  return countPaxPaidInFlags(parsePaxPaidFromJson(json, pax));
}
