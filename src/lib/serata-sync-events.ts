/**
 * Sincronizzazione client tra piantina live (SerataLiveMap) e elenco prenotazioni (EventTavoliSection)
 * sulla stessa pagina serata, oltre a `router.refresh()`.
 */
export const SERATA_RESERVATIONS_SYNC = "tavo:serata-reservations-sync";
export const SERATA_LIVE_SYNC = "tavo:serata-live-sync";

export type SerataSyncDetail = { eventId: string };
