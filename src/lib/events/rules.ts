/**
 * Regole funzionali sugli eventi (Serate) — centralizzate per facilitare modifiche.
 *
 * Tavò targeting attuale: discoteche. Una sola serata per club per giorno.
 * Per supportare in futuro aperitivo+serata, multi-sede o festival multi-day,
 * basta cambiare i flag qui sotto (o sostituirli con una colonna per tenant in DB).
 */

export const EVENT_RULES = {
  /**
   * Quando true, la creazione di una nuova serata fallisce se esiste già un evento
   * con status `scheduled` o `open` nello STESSO giorno (Europe/Rome) per il club.
   * Eventi `draft` e `cancelled` non sono considerati conflitti.
   *
   * Disattivare quando vorremo supportare:
   *  - aperitivo + serata stessa data
   *  - main + after-party
   *  - eventi multi-day con sovrapposizioni voluti
   *
   * Possibile evoluzione: scopare per `(tenant_id, location_id, day)` invece che
   * solo `(tenant_id, day)` se introdurremo locali con sedi separate.
   */
  oneEventPerDayPerTenant: true,
} as const;

/**
 * Day-key normalizzata in fuso Europe/Rome (YYYY-MM-DD).
 * Due eventi con la stessa day-key sono "stesso giorno" lato operativo.
 */
export function dayKeyRome(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/Rome" });
  } catch {
    return "";
  }
}
