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

  /**
   * No-show automatico (T1). Minuti di tolleranza dopo `events.date_start` oltre i
   * quali una prenotazione ancora `RESERVED` (mai presentatasi) viene marcata
   * automaticamente `NO_SHOW`. La prenotazione non ha un orario d'arrivo proprio,
   * quindi l'unico ancoraggio temporale è l'inizio serata (`date_start`).
   *
   * Offset fisso (non per-evento): nessuna colonna config esiste oggi. Per supportare
   * override per-serata in futuro basta aggiungere `events.no_show_offset_minutes`
   * (migration a mano) e farne fallback su questo valore.
   */
  noShowGraceMinutes: 90,
} as const;

/**
 * Istante (ISO) oltre il quale una prenotazione RESERVED non presentata è no-show.
 * `null` se `dateStart` non è una data valida.
 */
export function noShowDeadlineIso(dateStartIso: string): string | null {
  const t = new Date(dateStartIso).getTime();
  if (!Number.isFinite(t)) return null;
  return new Date(t + EVENT_RULES.noShowGraceMinutes * 60_000).toISOString();
}

/**
 * True se, a `nowIso`, la deadline di no-show (`date_start` + grace) è superata.
 * Confronto su timestamp assoluti (entrambi UTC), robusto a differenze di formato ISO.
 */
export function isPastNoShowDeadline(dateStartIso: string, nowIso: string): boolean {
  const deadline = noShowDeadlineIso(dateStartIso);
  if (!deadline) return false;
  const now = new Date(nowIso).getTime();
  if (!Number.isFinite(now)) return false;
  return now >= new Date(deadline).getTime();
}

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

/**
 * Ora del giorno (00–23) in fuso Europe/Rome, come stringa a 2 cifre.
 * Usata per raggruppare gli ordini per fascia oraria: il timestamp è salvato in
 * UTC, quindi uno slice della stringa ISO darebbe l'ora UTC (sfalsata di 1-2h in
 * discoteca, dove gli ordini cadono spesso dopo mezzanotte locale).
 */
export function hourKeyRome(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Rome",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .format(new Date(iso))
      .padStart(2, "0");
  } catch {
    return "??";
  }
}
