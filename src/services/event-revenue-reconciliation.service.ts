import "server-only";
/**
 * T3 — Riconciliazione incassi serata.
 *
 * Modello "cover e consumo separati" (deciso col cliente pilota): i due flussi NON
 * si confrontano l'uno con l'altro. Si valida ciascun lato internamente e si produce
 * un report combinato:
 *   - cover (ingresso/tavolo): da `reservation-payments.service` (paxPrices/paxPaid);
 *   - consumo (bottiglie/drink): `event_orders.total_cents`, semantica ricavi identica
 *     a `event-analytics.service` (TERMINATO = realizzato, INVIATO/LETTO = in corso).
 *
 * "reconciled" = nessun blocco: niente cover da incassare, nessun ordine ancora aperto,
 * nessuna anomalia cover. Non esiste POS esterno: Tavò è la sola fonte di verità.
 * Unità canonica: centesimi interi.
 */

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { eventOrders } from "@/db/schema";
import {
  getEventPaymentsSummary,
  type EventPaymentsRow,
} from "@/services/reservation-payments.service";

/** Ordini non terminali (impegnano un incasso non ancora chiuso) → bloccano la riconciliazione. */
const OPEN_ORDER_STATUSES = new Set(["BOZZA", "INVIATO", "LETTO"]);
const IN_PROGRESS_STATUSES = new Set(["INVIATO", "LETTO"]);

export type EventRevenueReconciliation = {
  event: { id: string; name: string; dateStart: string; currency: string };
  cover: {
    totalCents: number;
    collectedCents: number;
    outstandingCents: number;
    reservations: number;
    fullyPaidReservations: number;
    anomalies: number;
  };
  consumption: {
    /** Ordini TERMINATO. */
    revenueDoneCents: number;
    /** Ordini INVIATO + LETTO. */
    revenueInProgressCents: number;
    /** Ordini BOZZA + INVIATO + LETTO (non chiusi). */
    openOrders: number;
    byStatus: Record<string, number>;
  };
  serata: {
    /** Incasso realizzato = cover incassato + consumo TERMINATO (due flussi separati, sommati). */
    incassoCents: number;
    reconciled: boolean;
    /** Motivi per cui la serata non è ancora riconciliata (vuoto ⇒ reconciled). */
    blockers: Array<"cover_outstanding" | "open_orders" | "cover_anomalies">;
  };
  rows: EventPaymentsRow[];
};

export async function reconcileEventRevenue(
  tenantId: string,
  eventId: string
): Promise<EventRevenueReconciliation | null> {
  const summary = await getEventPaymentsSummary(tenantId, eventId);
  if (!summary) return null;

  const orderRows = await db
    .select({ status: eventOrders.status, totalCents: eventOrders.totalCents })
    .from(eventOrders)
    .where(and(eq(eventOrders.tenantId, tenantId), eq(eventOrders.eventId, eventId)));

  const byStatus: Record<string, number> = {};
  let revenueDoneCents = 0;
  let revenueInProgressCents = 0;
  let openOrders = 0;
  for (const o of orderRows) {
    byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
    if (o.status === "TERMINATO") {
      revenueDoneCents += o.totalCents;
    } else if (IN_PROGRESS_STATUSES.has(o.status)) {
      revenueInProgressCents += o.totalCents;
    }
    if (OPEN_ORDER_STATUSES.has(o.status)) openOrders += 1;
  }

  const fullyPaidReservations = summary.rows.filter((r) => r.fullyPaid).length;

  const blockers: EventRevenueReconciliation["serata"]["blockers"] = [];
  if (summary.totals.coverOutstandingCents > 0) blockers.push("cover_outstanding");
  if (openOrders > 0) blockers.push("open_orders");
  if (summary.totals.anomalies > 0) blockers.push("cover_anomalies");

  return {
    event: summary.event,
    cover: {
      totalCents: summary.totals.coverTotalCents,
      collectedCents: summary.totals.coverCollectedCents,
      outstandingCents: summary.totals.coverOutstandingCents,
      reservations: summary.totals.reservations,
      fullyPaidReservations,
      anomalies: summary.totals.anomalies,
    },
    consumption: { revenueDoneCents, revenueInProgressCents, openOrders, byStatus },
    serata: {
      incassoCents: summary.totals.coverCollectedCents + revenueDoneCents,
      reconciled: blockers.length === 0,
      blockers,
    },
    rows: summary.rows,
  };
}
