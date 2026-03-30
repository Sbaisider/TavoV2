/**
 * Client / API shape for serata live state: standard venue table or event-only extra table.
 * Single `event_table_live` source; `kind` discriminates routing (PATCH path).
 *
 * Modello v1 (serata): al più uno stato live corrente per tavolo (standard o extra) per evento.
 * Non supportato: split/merge tavolo, più prenotazioni operative simultanee sullo stesso tavolo.
 */
export type LiveRow = {
  id: string;
  kind: "venue" | "extra";
  venueTableId: string | null;
  eventExtraTableId: string | null;
  /**
   * Etichetta solo per UI (codice venue o nome extra), derivata da `venue_tables` / `event_extra_tables`.
   * Non è chiave di business, non usare per matching, update o collegamenti logici.
   */
  displayCode: string;
  liveStatus: "FREE" | "RESERVED" | "ACTIVE";
  peopleCount: number;
  payersCount: number;
  paymentSummary: string | null;
  prName: string | null;
  notes: string | null;
  /** Fonte operativa unica per nome prenotazione/ospite in serata (tabella, mappa, pannello). */
  guestName: string | null;
  /** Presente quando esiste una prenotazione operativa sullo stesso tavolo (lettura unificata con lista). */
  reservationId?: string | null;
  /** Da `table_reservations.zone` quando la prenotazione operativa esiste. */
  zone?: string | null;
};
