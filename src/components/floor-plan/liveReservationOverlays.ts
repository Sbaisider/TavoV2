import type { FloorplanObject } from "@/db/schema";

/** Dati minimi per overlay runtime (stesso contratto lato lista serata / GET reservations). */
export type LiveMapReservation = {
  id: string;
  venueTableId: string;
  guestName: string | null;
  pax: number;
  status: string;
  operationalMatter: "ACTIVE" | "CANCELLED" | "HISTORICAL";
};

export const LIVE_RESERVATION_CHIP_H = 16;
export const LIVE_RESERVATION_STACK_GAP = 4;

/** Altezza extra nel sistema locale del tavolo (sotto `o.height`) così il viewBox include l’overlay. */
export function tableReservationOverflowHeightBelow(reservationCount: number): number {
  if (reservationCount <= 0) return 0;
  return (
    LIVE_RESERVATION_STACK_GAP +
    reservationCount * LIVE_RESERVATION_CHIP_H +
    (reservationCount - 1) * LIVE_RESERVATION_STACK_GAP
  );
}

export function reservationEligibleForMapOverlay(r: LiveMapReservation): boolean {
  return r.operationalMatter === "ACTIVE";
}

/** Solo tavoli con oggetto piantina (stessi `tableObjects` della live). */
export function filterReservationsForPlacedVenueTables(
  reservations: LiveMapReservation[],
  placedVenueTableIds: Set<string>
): LiveMapReservation[] {
  const out: LiveMapReservation[] = [];
  for (const r of reservations) {
    if (!reservationEligibleForMapOverlay(r)) continue;
    if (!placedVenueTableIds.has(r.venueTableId)) continue;
    out.push(r);
  }
  return out;
}

export function groupReservationsByVenueTableId(
  rows: LiveMapReservation[]
): Map<string, LiveMapReservation[]> {
  const m = new Map<string, LiveMapReservation[]>();
  for (const r of rows) {
    const list = m.get(r.venueTableId);
    if (list) list.push(r);
    else m.set(r.venueTableId, [r]);
  }
  for (const [, list] of m) {
    list.sort((a, b) => a.id.localeCompare(b.id));
  }
  return m;
}

export type LiveReservationOverlayRect = {
  reservationId: string;
  venueTableId: string;
  /** Rettangolo in coordinate locali al `<g translate rotate>` del tavolo (come il rect del tavolo). */
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
};

function overlayLabel(r: LiveMapReservation): string {
  const name = r.guestName?.trim() ? r.guestName.trim() : "Prenotazione";
  const pax = typeof r.pax === "number" && r.pax >= 0 ? r.pax : 0;
  const st = r.status === "SEATED" ? "seduti" : r.status === "RESERVED" ? "riservati" : r.status;
  return `${name} · ${pax} pax · ${st}`;
}

/**
 * Rettangoli sotto il tavolo, impilati dal basso o deterministici (ordinamento per `id` già nel gruppo).
 */
export function computeReservationOverlayRectsForTable(
  o: FloorplanObject,
  tableReservations: LiveMapReservation[]
): LiveReservationOverlayRect[] {
  if (tableReservations.length === 0) return [];
  const w = o.width;
  const x = 0;
  const out: LiveReservationOverlayRect[] = [];
  let y = o.height + LIVE_RESERVATION_STACK_GAP;
  for (const r of tableReservations) {
    out.push({
      reservationId: r.id,
      venueTableId: r.venueTableId,
      x,
      y,
      width: w,
      height: LIVE_RESERVATION_CHIP_H,
      label: overlayLabel(r),
    });
    y += LIVE_RESERVATION_CHIP_H + LIVE_RESERVATION_STACK_GAP;
  }
  return out;
}
