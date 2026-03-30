/**
 * Logica condivisa tra form prenotazioni tabellare e pannello piantina live.
 * Allineata a `normalizePaxPaymentJson` / array per-pax su `table_reservations.pax_payment_json`.
 */

export type PaxPaymentMethod = "carta" | "contanti";

export function parsePaxPaymentMethodsFromJson(
  json: string | null | undefined,
  pax: number
): PaxPaymentMethod[] {
  if (pax <= 0) return [];
  if (!json?.trim()) return Array.from({ length: pax }, () => "contanti" as const);
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return Array.from({ length: pax }, () => "contanti" as const);
    const out: PaxPaymentMethod[] = [];
    for (let i = 0; i < pax; i++) {
      const m = arr[i];
      out.push(m === "carta" ? "carta" : "contanti");
    }
    return out;
  } catch {
    return Array.from({ length: pax }, () => "contanti" as const);
  }
}

export function paymentCountsFromMethods(methods: PaxPaymentMethod[]): {
  carta: number;
  contanti: number;
} {
  let carta = 0;
  for (const m of methods) {
    if (m === "carta") carta++;
  }
  return { carta, contanti: methods.length - carta };
}

/** `cartaCount` viene clampato a [0, pax]; il resto sono contanti. */
export function buildPaxPaymentMethodsFromCartaCount(pax: number, cartaCount: number): PaxPaymentMethod[] {
  const p = Math.max(0, Math.round(pax));
  const c = Math.min(Math.max(0, Math.round(cartaCount)), p);
  const arr: PaxPaymentMethod[] = [];
  for (let i = 0; i < c; i++) arr.push("carta");
  for (let i = arr.length; i < p; i++) arr.push("contanti");
  return arr;
}
