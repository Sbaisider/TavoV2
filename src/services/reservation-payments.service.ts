import "server-only";
/**
 * T2/T3 — Pagamenti prenotazione (cover/ingresso): aggregati, ricevuta e azioni.
 *
 * Modello prodotto (deciso col cliente pilota): cover e consumo sono flussi SEPARATI.
 *   - cover/ingresso = `table_reservations.pax_prices_json` (EUR) + `pax_paid_json` (incassato)
 *     + `pax_payment_json` (metodo per pax). Tavò è fonte di verità di questo flusso.
 *   - consumo (bottiglie/drink) = `event_orders.total_cents` — vedi
 *     `event-revenue-reconciliation.service` (T3), che combina i due lati SENZA confrontarli.
 *
 * Unità canonica: centesimi interi (i prezzi cover sono EUR float in JSON → conversione qui).
 */

import type { TableReservation } from "@/db/schema";
import * as eventsRepo from "@/repos/events.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import { parsePaxPaidFromJson } from "@/lib/pax-paid";
import { parsePaxPaymentMethodsFromJson, type PaxPaymentMethod } from "@/lib/pax-payment";
import {
  parsePaxPricesArrayFromJson,
  paxJsonArrayLength,
  eurToCents,
} from "@/lib/pax-prices-total";
import {
  updateReservation,
  type CreateReservationResult,
} from "@/services/reservations.service";
import { RESERVATION_NOT_FOUND_CODE } from "@/lib/reservation-error-codes";

/** Incoerenza interna al lato cover di una prenotazione (nessun confronto con gli ordini). */
export type CoverAnomaly =
  | { code: "PAID_WITH_ZERO_PRICE"; paxIndex: number }
  | { code: "UNPAID_WITH_PRICE"; paxIndex: number; priceCents: number }
  | {
      code: "ARRAY_LENGTH_MISMATCH";
      field: "paxPricesJson" | "paxPaidJson" | "paxPaymentJson";
      expected: number;
      got: number;
    };

export type CoverPaxLine = {
  index: number;
  priceCents: number;
  paid: boolean;
  method: PaxPaymentMethod;
};

export type ReservationCover = {
  reservationId: string;
  guestName: string | null;
  pax: number;
  status: TableReservation["status"];
  lines: CoverPaxLine[];
  coverTotalCents: number;
  coverCollectedCents: number;
  coverOutstandingCents: number;
  cartaCount: number;
  contantiCount: number;
  paidCount: number;
  /** Qualcosa da incassare (>0) ed effettivamente tutto incassato. */
  fullyPaid: boolean;
  anomalies: CoverAnomaly[];
};

type CoverInputRow = Pick<
  TableReservation,
  "id" | "guestName" | "pax" | "status" | "paxPricesJson" | "paxPaidJson" | "paxPaymentJson"
>;

/**
 * Calcola il riepilogo cover di una singola prenotazione dai suoi array per-pax.
 * Puro: nessun accesso DB. Converte i prezzi EUR in centesimi (unità canonica).
 */
export function computeReservationCover(row: CoverInputRow): ReservationCover {
  const pax = Math.max(0, row.pax);
  const pricesEur = parsePaxPricesArrayFromJson(row.paxPricesJson, pax);
  const paid = parsePaxPaidFromJson(row.paxPaidJson, pax);
  const methods = parsePaxPaymentMethodsFromJson(row.paxPaymentJson, pax);

  const lines: CoverPaxLine[] = [];
  let coverTotalCents = 0;
  let coverCollectedCents = 0;
  let cartaCount = 0;
  let paidCount = 0;
  const anomalies: CoverAnomaly[] = [];

  for (let i = 0; i < pax; i++) {
    const priceCents = eurToCents(pricesEur[i] ?? 0);
    const isPaid = paid[i] ?? false;
    const method = methods[i] ?? "contanti";
    lines.push({ index: i, priceCents, paid: isPaid, method });
    coverTotalCents += priceCents;
    if (isPaid) {
      coverCollectedCents += priceCents;
      paidCount += 1;
    }
    if (method === "carta") cartaCount += 1;
    if (isPaid && priceCents === 0) {
      anomalies.push({ code: "PAID_WITH_ZERO_PRICE", paxIndex: i });
    }
    if (!isPaid && priceCents > 0) {
      anomalies.push({ code: "UNPAID_WITH_PRICE", paxIndex: i, priceCents });
    }
  }

  // Lunghezza array persistiti ≠ pax → dato sporco da segnalare (non corregge nulla).
  const lenChecks: Array<["paxPricesJson" | "paxPaidJson" | "paxPaymentJson", string | null]> = [
    ["paxPricesJson", row.paxPricesJson],
    ["paxPaidJson", row.paxPaidJson],
    ["paxPaymentJson", row.paxPaymentJson],
  ];
  for (const [field, json] of lenChecks) {
    const len = paxJsonArrayLength(json);
    if (len !== null && len !== pax) {
      anomalies.push({ code: "ARRAY_LENGTH_MISMATCH", field, expected: pax, got: len });
    }
  }

  const coverOutstandingCents = coverTotalCents - coverCollectedCents;
  return {
    reservationId: row.id,
    guestName: row.guestName ?? null,
    pax,
    status: row.status,
    lines,
    coverTotalCents,
    coverCollectedCents,
    coverOutstandingCents,
    cartaCount,
    contantiCount: pax - cartaCount,
    paidCount,
    fullyPaid: coverTotalCents > 0 && coverOutstandingCents === 0,
    anomalies,
  };
}

export type EventPaymentsRow = ReservationCover & {
  venueTableCode: string | null;
  zone: string | null;
};

export type EventPaymentsSummary = {
  event: { id: string; name: string; dateStart: string; currency: string };
  rows: EventPaymentsRow[];
  totals: {
    reservations: number;
    paxTotal: number;
    coverTotalCents: number;
    coverCollectedCents: number;
    coverOutstandingCents: number;
    paidCount: number;
    anomalies: number;
  };
};

/**
 * Riepilogo pagamenti cover dell'intera serata (T2). Esclude le prenotazioni
 * CANCELLED (annullate, nessun incasso). Ordinate come arrivano dal repo (createdAt asc).
 */
export async function getEventPaymentsSummary(
  tenantId: string,
  eventId: string
): Promise<EventPaymentsSummary | null> {
  const event = await eventsRepo.getById(eventId);
  if (!event || event.tenantId !== tenantId) return null;

  const reservations = await tableReservationsRepo.listByEventId(eventId);
  const tables = await venueTablesRepo.listByTenantId(tenantId);
  const codeById = new Map(tables.map((t) => [t.id, t.code]));

  const rows: EventPaymentsRow[] = [];
  const totals = {
    reservations: 0,
    paxTotal: 0,
    coverTotalCents: 0,
    coverCollectedCents: 0,
    coverOutstandingCents: 0,
    paidCount: 0,
    anomalies: 0,
  };

  for (const r of reservations) {
    if (r.status === "CANCELLED") continue;
    const cover = computeReservationCover(r);
    rows.push({
      ...cover,
      venueTableCode: codeById.get(r.venueTableId) ?? null,
      zone: r.zone ?? null,
    });
    totals.reservations += 1;
    totals.paxTotal += cover.pax;
    totals.coverTotalCents += cover.coverTotalCents;
    totals.coverCollectedCents += cover.coverCollectedCents;
    totals.coverOutstandingCents += cover.coverOutstandingCents;
    totals.paidCount += cover.paidCount;
    totals.anomalies += cover.anomalies.length;
  }

  return {
    event: {
      id: event.id,
      name: event.name,
      dateStart: event.dateStart,
      currency: event.currency,
    },
    rows,
    totals,
  };
}

export type ReservationReceipt = {
  event: { id: string; name: string; dateStart: string; currency: string };
  venueTableCode: string | null;
  zone: string | null;
  prName: string | null;
  notes: string | null;
  cover: ReservationCover;
};

/** Dati per la ricevuta (PDF/printable) di una singola prenotazione (T2). */
export async function getReservationReceipt(
  tenantId: string,
  reservationId: string
): Promise<ReservationReceipt | null> {
  const row = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!row) return null;
  const event = await eventsRepo.getById(row.eventId);
  if (!event || event.tenantId !== tenantId) return null;
  const table = await venueTablesRepo.getById(row.venueTableId);

  return {
    event: {
      id: event.id,
      name: event.name,
      dateStart: event.dateStart,
      currency: event.currency,
    },
    venueTableCode: table?.code ?? null,
    zone: row.zone ?? null,
    prName: row.prName ?? null,
    notes: row.notes ?? null,
    cover: computeReservationCover(row),
  };
}

/**
 * T3 — "marca pagamento completo": imposta `paxPaid` a true per ogni pax della
 * prenotazione. Riusa `updateReservation` (guard ottimistica + riconciliazione live),
 * quindi richiede serata operabile e prenotazione ACTIVE. No-op (paxPaid=[]) se pax<=0.
 */
export async function markReservationCoverFullyPaid(
  tenantId: string,
  reservationId: string,
  expectedUpdatedAt: string
): Promise<CreateReservationResult> {
  const row = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!row) {
    return { ok: false, code: RESERVATION_NOT_FOUND_CODE, message: "Prenotazione non trovata" };
  }
  const pax = Math.max(0, row.pax);
  const paxPaid = Array.from({ length: pax }, () => true);
  return updateReservation(tenantId, reservationId, {
    venueTableId: row.venueTableId,
    expectedUpdatedAt,
    detailKeys: new Set(["paxPaid"]),
    details: { paxPaid },
  });
}
