/**
 * Client / API shape for serata live state. Single `event_table_live` row per
 * `venue_table_id` nell’evento. `tableKind` distingue tavolo strutturale da tavolo creato in serata.
 */
export type LiveRow = {
  id: string;
  venueTableId: string;
  tableKind: "structural" | "live_event";
  createdForEventId: string | null;
  /**
   * Etichetta solo per UI (codice venue o nome tavolo live), derivata da `venue_tables`.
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
  /** Da `table_reservations.status` quando `reservationId` è valorizzato (sincronizza stato con UI live). */
  reservationStatus?: "RESERVED" | "SEATED" | "CANCELLED" | null;
  /** Da `table_reservations` quando la prenotazione operativa esiste (pannello piantina / pagamenti per pax). */
  paxPaymentJson?: string | null;
  paxPricesJson?: string | null;
  paxPaidJson?: string | null;
  /** Posizione runtime mappa serata (`event_table_live.map_canvas_*`). */
  mapCanvasX?: number | null;
  mapCanvasY?: number | null;
  mapCanvasW?: number | null;
  mapCanvasH?: number | null;
  mapCanvasRotation?: number | null;
};

/**
 * Chiave stabile per i dati server della riga live (non cambia se `live` è un nuovo oggetto con gli stessi valori).
 * Usata nel modale piantina per evitare reset del form a ogni re-render / polling.
 */
export function liveRowPropsSyncKey(live: LiveRow): string {
  return [
    live.id,
    live.venueTableId,
    live.tableKind,
    live.createdForEventId ?? "",
    live.displayCode,
    live.liveStatus,
    live.peopleCount,
    live.payersCount,
    live.paymentSummary ?? "",
    live.prName ?? "",
    live.notes ?? "",
    live.guestName ?? "",
    live.zone ?? "",
    live.reservationId ?? "",
    live.reservationStatus ?? "",
    live.paxPaymentJson ?? "",
    live.paxPricesJson ?? "",
    live.paxPaidJson ?? "",
    live.mapCanvasX ?? "",
    live.mapCanvasY ?? "",
    live.mapCanvasW ?? "",
    live.mapCanvasH ?? "",
    live.mapCanvasRotation ?? "",
  ].join("\u0001");
}
