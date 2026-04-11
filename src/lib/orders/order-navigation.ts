/**
 * Navigazione UI per il dominio **ordini serata** (Cambusa + Serate).
 *
 * Modello unico: ogni ordine nasce nel contesto di una **prenotazione esistente** della serata
 * (`table_reservations` per l’evento). Tavolo, ospite e contesto operativo derivano dalla prenotazione.
 *
 * - **Cambusa → Ordini serata:** si sceglie prima la prenotazione (lista serata aperta), poi il composer.
 * - **Serate → dettaglio/elenco prenotazioni:** la prenotazione è già nota; stesso URL composer con `reservationId`.
 *
 * È vietato usare qui un flusso “solo tavolo” senza prenotazione: non passare `venueTableId` al posto di `reservationId`.
 */

const ORDINI_SERATA_SEGMENT = "cambusa/ordini-serata";
const NUOVO_SEGMENT = "nuovo";

/** Percorso relativo alla root club (`/app/club/[clubSlug]/…`). */
export const CLUB_ORDER_COMPOSER_PATH = `${ORDINI_SERATA_SEGMENT}/${NUOVO_SEGMENT}` as const;

/** Query per aprire il composer: contesto canonico = prenotazione serata. */
export type ClubOrderComposerQuery = {
  reservationId: string;
  /** Opzionale: coerenza con la serata e link diretti da Serate. */
  eventId?: string;
  /** Bozza creata via API (`from-cambusa` / `from-serata`). */
  orderId?: string;
};

/**
 * URL del composer ordine. Richiede sempre `reservationId` (prenotazione serata).
 */
export function clubOrderComposerHref(clubSlug: string, query: ClubOrderComposerQuery): string {
  const base = `/app/club/${encodeURIComponent(clubSlug)}/${ORDINI_SERATA_SEGMENT}/${NUOVO_SEGMENT}`;
  const p = new URLSearchParams();
  p.set("reservationId", query.reservationId);
  if (query.eventId) p.set("eventId", query.eventId);
  if (query.orderId) p.set("orderId", query.orderId);
  return `${base}?${p.toString()}`;
}

/**
 * Landing Cambusa senza prenotazione ancora scelta: istruzioni + elenco su Ordini serata.
 * Non apre il composer senza `reservationId`.
 */
export function clubOrderComposerPickerHref(clubSlug: string): string {
  return `/app/club/${encodeURIComponent(clubSlug)}/${ORDINI_SERATA_SEGMENT}/${NUOVO_SEGMENT}`;
}
