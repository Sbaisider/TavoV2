/**
 * Origine UI dell’ordine (`source_ui`): contesto applicativo (Cambusa vs Serate), fissata **solo** dal server in base
 * al percorso API chiamato. L’attore creatore è tracciato a parte (`created_by_user_id` → utente): non confondere le due.
 * Non esporre scelta all’utente e non accettare `source_ui` arbitrario dal client su un endpoint generico.
 */

export const EVENT_ORDER_SOURCE_UI = {
  CAMBUSA_ORDINI_SERATA: "CAMBUSA_ORDINI_SERATA",
  SERATA_PRENOTAZIONE: "SERATA_PRENOTAZIONE",
} as const;

export type EventOrderSourceUi = (typeof EVENT_ORDER_SOURCE_UI)[keyof typeof EVENT_ORDER_SOURCE_UI];

export function isEventOrderSourceUi(v: string): v is EventOrderSourceUi {
  return v === EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA || v === EVENT_ORDER_SOURCE_UI.SERATA_PRENOTAZIONE;
}

/** Etichetta leggibile dell’origine UI (contesto Cambusa / Serate), senza nome creatore. */
export function formatEventOrderUiOriginForDisplay(sourceUi: EventOrderSourceUi): string {
  if (sourceUi === EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA) return "Cambusa";
  return "Serate";
}
