/**
 * Testo compatto per `event_table_live.payment_summary` derivato dai JSON di `table_reservations`
 * (stesso significato della UI lista prenotazioni).
 */
export function buildPaymentSummaryForLiveFromReservation(
  pax: number,
  paxPaymentJson: string | null,
  paxPricesJson: string | null
): string | null {
  if (pax <= 0) return null;
  const parts: string[] = [];
  if (paxPaymentJson) {
    try {
      const arr = JSON.parse(paxPaymentJson) as unknown;
      if (Array.isArray(arr)) {
        let carta = 0;
        let contanti = 0;
        for (const x of arr) {
          if (x === "carta") carta++;
          else if (x === "contanti") contanti++;
        }
        const payBits: string[] = [];
        if (carta) payBits.push(`carta ×${carta}`);
        if (contanti) payBits.push(`contanti ×${contanti}`);
        if (payBits.length) parts.push(payBits.join(", "));
      }
    } catch {
      /* ignore */
    }
  }
  if (paxPricesJson) {
    try {
      const arr = JSON.parse(paxPricesJson) as unknown;
      if (Array.isArray(arr)) {
        let sum = 0;
        for (let i = 0; i < Math.min(pax, arr.length); i++) {
          const v = arr[i];
          const n = typeof v === "number" ? v : Number(v);
          if (Number.isFinite(n) && n > 0) sum += n;
        }
        if (sum > 0) {
          parts.push(
            `Tot. € ${sum.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          );
        }
      }
    } catch {
      /* ignore */
    }
  }
  return parts.length ? parts.join(" · ") : null;
}
