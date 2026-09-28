import "server-only";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { hourKeyRome } from "@/lib/events/rules";
import { parsePaxPricesArrayFromJson, eurToCents } from "@/lib/pax-prices-total";
import { parsePaxPaidFromJson } from "@/lib/pax-paid";
import {
  eventOrderItems,
  eventOrders,
  eventTableLive,
  events,
  prListEntries,
  prLists,
  products,
  stockMovements,
  tableReservations,
  venueTables,
  warehouseZones,
} from "@/db/schema";

/**
 * Analytics di serata (F7 v1, 2026-06-12). Aggregati read-only su dati già
 * esistenti: prenotazioni, ordini e righe ordine della singola serata.
 *
 * Semantica ricavi (modello a "pavimento tavolo", 2026-07-05):
 *   - revenueCentsDone = INCASSO. Per ogni TAVOLO conta max(consumo ordini TERMINATO,
 *     prezzo dei paganti che hanno CONFERMATO il pagamento `pax_paid`). I WALK-IN
 *     aggiungono il loro totale ordini TERMINATO. Così: pagare il tavolo aggiorna
 *     l'incasso anche senza ordini; se consumano oltre il budget conta il consumo
 *     (niente doppio conteggio). Vedi {@link computeDoneIncassoByEvent}.
 *   - revenueCentsInProgress = somma total_cents di INVIATO + LETTO (impegnato, non chiuso).
 *   - avgOrderCentsDone = media sul solo ricavo ORDINI terminati (il pavimento tavolo
 *     non è legato a un ordine, quindi resta fuori dalla media per-ordine).
 *   - le BOZZA e gli ANNULLATO non contano mai come ricavo.
 * Top prodotti e breakdown zone usano SOLO ordini TERMINATO, coerenti con il
 * consumo fisico dello stock (markOrderDone).
 */

export type EventAnalytics = {
  reservations: {
    total: number;
    active: number;
    cancelled: number;
    noShow: number;
    paxTotal: number;
    paxActive: number;
  };
  orders: {
    total: number;
    byStatus: Record<string, number>;
    tableCount: number;
    walkinCount: number;
    revenueCentsDone: number;
    revenueCentsInProgress: number;
    avgOrderCentsDone: number;
  };
  topProducts: Array<{
    productId: string;
    name: string;
    quantity: number;
    revenueCents: number;
  }>;
  zones: Array<{
    zoneId: string;
    zoneName: string;
    ordersCount: number;
    revenueCents: number;
  }>;
};

const REVENUE_IN_PROGRESS_STATUSES = new Set(["INVIATO", "LETTO"]);

function emptyAnalytics(): EventAnalytics {
  return {
    reservations: { total: 0, active: 0, cancelled: 0, noShow: 0, paxTotal: 0, paxActive: 0 },
    orders: {
      total: 0,
      byStatus: {},
      tableCount: 0,
      walkinCount: 0,
      revenueCentsDone: 0,
      revenueCentsInProgress: 0,
      avgOrderCentsDone: 0,
    },
    topProducts: [],
    zones: [],
  };
}

/**
 * Analytics di una singola serata. Wrapper su {@link computeAnalytics} con un
 * solo evento (semantica e numeri identici alla v1).
 */
export async function getEventAnalytics(
  tenantId: string,
  eventId: string
): Promise<EventAnalytics> {
  return computeAnalytics(tenantId, [eventId]);
}

/**
 * AN6 — Analytics aggregate su un intervallo di date custom. Stessa forma e
 * semantica ricavi di {@link getEventAnalytics}, ma sommata su tutte le serate
 * del tenant la cui `date_start` cade in [from, to] (estremi inclusi).
 *
 * `from`/`to` accettano "YYYY-MM-DD" (giorno intero, fuso UTC) o un ISO datetime
 * completo. Ritorna anche il numero di serate incluse nell'intervallo.
 */
export async function getRangeAnalytics(
  tenantId: string,
  from: string,
  to: string
): Promise<{ from: string; to: string; eventCount: number; analytics: EventAnalytics }> {
  const fromIso = /^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00.000Z` : from;
  const toIso = /^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999Z` : to;

  const evs = await db
    .select({ id: events.id })
    .from(events)
    .where(
      and(
        eq(events.tenantId, tenantId),
        gte(events.dateStart, fromIso),
        lte(events.dateStart, toIso)
      )
    );
  const ids = evs.map((e) => e.id);
  const analytics = await computeAnalytics(tenantId, ids);
  return { from: fromIso, to: toIso, eventCount: ids.length, analytics };
}

/**
 * Pavimento incasso (centesimi) di una prenotazione: somma dei prezzi dei SOLI
 * paganti che hanno confermato il pagamento (`pax_paid`). Pagamento parziale →
 * conta solo la quota pagata. `pax_prices` sono in EUR, si convertono in centesimi.
 */
function paidFloorCents(
  paxPricesJson: string | null,
  paxPaidJson: string | null,
  pax: number
): number {
  const prices = parsePaxPricesArrayFromJson(paxPricesJson, pax);
  const paid = parsePaxPaidFromJson(paxPaidJson, pax);
  let eur = 0;
  for (let i = 0; i < pax; i++) {
    if (paid[i]) eur += prices[i] ?? 0;
  }
  return eurToCents(eur);
}

/**
 * INCASSO "done" (centesimi) per evento — modello a pavimento tavolo (2026-07-05):
 *   - TAVOLO → max(consumo ordini TERMINATO del tavolo, pavimento pagato del tavolo)
 *   - WALK-IN → totale ordini TERMINATO
 * Prenotazioni CANCELLED/NO_SHOW: nessun pavimento; un eventuale ordine TERMINATO
 * residuo conta comunque a consumo (non si perde incasso già servito).
 * Ritorna Map<eventId, incassoCents> (0 se l'evento non ha nulla).
 */
async function computeDoneIncassoByEvent(
  tenantId: string,
  eventIds: string[]
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (eventIds.length === 0) return out;
  for (const id of eventIds) out.set(id, 0);

  // Ordini TERMINATO: consumo tavolo per prenotazione + walk-in per evento.
  const orders = await db
    .select({
      eventId: eventOrders.eventId,
      reservationId: eventOrders.reservationId,
      orderType: eventOrders.orderType,
      totalCents: eventOrders.totalCents,
    })
    .from(eventOrders)
    .where(
      and(
        eq(eventOrders.tenantId, tenantId),
        eq(eventOrders.status, "TERMINATO"),
        inArray(eventOrders.eventId, eventIds)
      )
    );

  const consumoByRes = new Map<string, number>();
  const walkinByEvent = new Map<string, number>();
  const resIdsWithOrdersByEvent = new Map<string, Set<string>>();
  for (const o of orders) {
    if (o.orderType === "WALKIN" || !o.reservationId) {
      walkinByEvent.set(o.eventId, (walkinByEvent.get(o.eventId) ?? 0) + o.totalCents);
    } else {
      consumoByRes.set(o.reservationId, (consumoByRes.get(o.reservationId) ?? 0) + o.totalCents);
      if (!resIdsWithOrdersByEvent.has(o.eventId)) resIdsWithOrdersByEvent.set(o.eventId, new Set());
      resIdsWithOrdersByEvent.get(o.eventId)!.add(o.reservationId);
    }
  }

  // Prenotazioni: prezzi + pagato, per calcolare il pavimento.
  const resRows = await db
    .select({
      id: tableReservations.id,
      eventId: tableReservations.eventId,
      status: tableReservations.status,
      pax: tableReservations.pax,
      paxPricesJson: tableReservations.paxPricesJson,
      paxPaidJson: tableReservations.paxPaidJson,
    })
    .from(tableReservations)
    .where(
      and(eq(tableReservations.tenantId, tenantId), inArray(tableReservations.eventId, eventIds))
    );

  const resById = new Map(resRows.map((r) => [r.id, r]));
  // Prenotazioni da considerare per evento = attive + quelle con ordini TERMINATO.
  const resToConsiderByEvent = new Map<string, Set<string>>();
  const addRes = (eventId: string, resId: string) => {
    if (!resToConsiderByEvent.has(eventId)) resToConsiderByEvent.set(eventId, new Set());
    resToConsiderByEvent.get(eventId)!.add(resId);
  };
  for (const r of resRows) {
    if (r.status === "CANCELLED" || r.status === "NO_SHOW") continue;
    addRes(r.eventId, r.id);
  }
  for (const [evId, set] of resIdsWithOrdersByEvent) {
    for (const rid of set) addRes(evId, rid);
  }

  for (const evId of eventIds) {
    let total = walkinByEvent.get(evId) ?? 0;
    const set = resToConsiderByEvent.get(evId);
    if (set) {
      for (const rid of set) {
        const consumo = consumoByRes.get(rid) ?? 0;
        const r = resById.get(rid);
        const active = r != null && r.status !== "CANCELLED" && r.status !== "NO_SHOW";
        const floor = active && r ? paidFloorCents(r.paxPricesJson, r.paxPaidJson, r.pax) : 0;
        total += Math.max(consumo, floor);
      }
    }
    out.set(evId, total);
  }
  return out;
}

/**
 * Calcolo aggregato condiviso da {@link getEventAnalytics} (1 serata) e
 * {@link getRangeAnalytics} (N serate in un intervallo). `eventIds` vuoto →
 * tutti zeri (nessuna serata nello scope).
 */
async function computeAnalytics(
  tenantId: string,
  eventIds: string[]
): Promise<EventAnalytics> {
  if (eventIds.length === 0) return emptyAnalytics();

  // 1. Prenotazioni: aggregato in JS (cardinalità bassa per serata).
  const resRows = await db
    .select({ status: tableReservations.status, pax: tableReservations.pax })
    .from(tableReservations)
    .where(
      and(eq(tableReservations.tenantId, tenantId), inArray(tableReservations.eventId, eventIds))
    );

  const reservations = {
    total: resRows.length,
    active: 0,
    cancelled: 0,
    noShow: 0,
    paxTotal: 0,
    paxActive: 0,
  };
  for (const r of resRows) {
    reservations.paxTotal += r.pax;
    if (r.status === "CANCELLED") {
      reservations.cancelled += 1;
    } else if (r.status === "NO_SHOW") {
      reservations.noShow += 1;
    } else {
      reservations.active += 1;
      reservations.paxActive += r.pax;
    }
  }

  // 2. Ordini: stati, tipo, ricavi.
  const orderRows = await db
    .select({
      status: eventOrders.status,
      orderType: eventOrders.orderType,
      totalCents: eventOrders.totalCents,
    })
    .from(eventOrders)
    .where(and(eq(eventOrders.tenantId, tenantId), inArray(eventOrders.eventId, eventIds)));

  const byStatus: Record<string, number> = {};
  let tableCount = 0;
  let walkinCount = 0;
  // Ricavo dei soli ordini TERMINATO (serve per la media per-ordine). L'INCASSO
  // mostrato (revenueCentsDone) applica invece il pavimento tavolo, sotto.
  let orderRevenueDoneCents = 0;
  let revenueCentsInProgress = 0;
  let doneCount = 0;
  for (const o of orderRows) {
    byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
    if (o.orderType === "WALKIN") walkinCount += 1;
    else tableCount += 1;
    if (o.status === "TERMINATO") {
      orderRevenueDoneCents += o.totalCents;
      doneCount += 1;
    } else if (REVENUE_IN_PROGRESS_STATUSES.has(o.status)) {
      revenueCentsInProgress += o.totalCents;
    }
  }

  // INCASSO (modello a pavimento tavolo): per tavolo max(consumo, prezzo pagato) + walk-in.
  const incassoMap = await computeDoneIncassoByEvent(tenantId, eventIds);
  let revenueCentsDone = 0;
  for (const v of incassoMap.values()) revenueCentsDone += v;

  // 3. Top prodotti su ordini TERMINATO (snapshot nome/prezzo congelati all'aggiunta).
  const topProducts = await db
    .select({
      productId: eventOrderItems.productId,
      name: sql<string>`MAX(${eventOrderItems.nameSnapshot})`,
      quantity: sql<number>`SUM(${eventOrderItems.quantity})`,
      revenueCents: sql<number>`SUM(${eventOrderItems.quantity} * ${eventOrderItems.unitPriceCentsSnapshot})`,
    })
    .from(eventOrderItems)
    .innerJoin(eventOrders, eq(eventOrderItems.orderId, eventOrders.id))
    .where(
      and(
        eq(eventOrders.tenantId, tenantId),
        inArray(eventOrders.eventId, eventIds),
        eq(eventOrders.status, "TERMINATO")
      )
    )
    .groupBy(eventOrderItems.productId)
    .orderBy(sql`SUM(${eventOrderItems.quantity}) DESC`)
    .limit(20);

  // 4. Breakdown per zona (ordini TERMINATO). LEFT JOIN: zona eliminata → label fallback.
  const zoneRows = await db
    .select({
      zoneId: eventOrders.zoneId,
      zoneName: warehouseZones.name,
      ordersCount: sql<number>`COUNT(*)`,
      revenueCents: sql<number>`SUM(${eventOrders.totalCents})`,
    })
    .from(eventOrders)
    .leftJoin(warehouseZones, eq(eventOrders.zoneId, warehouseZones.id))
    .where(
      and(
        eq(eventOrders.tenantId, tenantId),
        inArray(eventOrders.eventId, eventIds),
        eq(eventOrders.status, "TERMINATO")
      )
    )
    .groupBy(eventOrders.zoneId)
    .orderBy(sql`SUM(${eventOrders.totalCents}) DESC`);

  return {
    reservations,
    orders: {
      total: orderRows.length,
      byStatus,
      tableCount,
      walkinCount,
      revenueCentsDone,
      revenueCentsInProgress,
      avgOrderCentsDone: doneCount > 0 ? Math.round(orderRevenueDoneCents / doneCount) : 0,
    },
    topProducts: topProducts.map((p) => ({
      productId: p.productId,
      name: p.name,
      quantity: Number(p.quantity) || 0,
      revenueCents: Number(p.revenueCents) || 0,
    })),
    zones: zoneRows.map((z) => ({
      zoneId: z.zoneId ?? "—",
      zoneName: z.zoneName ?? "Zona rimossa",
      ordersCount: Number(z.ordersCount) || 0,
      revenueCents: Number(z.revenueCents) || 0,
    })),
  };
}

// --- Confronto multi-serata (H.2 ridotta, 2026-06-12) ---

export type EventComparisonRow = {
  eventId: string;
  name: string;
  dateStart: string;
  reservationsActive: number;
  paxActive: number;
  ordersDone: number;
  revenueCentsDone: number;
  avgOrderCentsDone: number;
};

/**
 * Ultime N serate chiuse con i KPI principali, più recente prima.
 * Stessa semantica incasso di getEventAnalytics (pavimento tavolo).
 */
export async function compareClosedEvents(
  tenantId: string,
  limit = 10
): Promise<EventComparisonRow[]> {
  const closed = await db
    .select({ id: events.id, name: events.name, dateStart: events.dateStart })
    .from(events)
    .where(and(eq(events.tenantId, tenantId), eq(events.status, "closed")))
    .orderBy(desc(events.dateStart))
    .limit(Math.min(50, Math.max(1, limit)));

  if (closed.length === 0) return [];
  const ids = closed.map((e) => e.id);

  const [orderAgg, resAgg] = await Promise.all([
    db
      .select({
        eventId: eventOrders.eventId,
        ordersDone: sql<number>`COUNT(*)`,
        revenue: sql<number>`SUM(${eventOrders.totalCents})`,
      })
      .from(eventOrders)
      .where(
        and(
          eq(eventOrders.tenantId, tenantId),
          eq(eventOrders.status, "TERMINATO"),
          inArray(eventOrders.eventId, ids)
        )
      )
      .groupBy(eventOrders.eventId),
    db
      .select({
        eventId: tableReservations.eventId,
        cnt: sql<number>`COUNT(*)`,
        pax: sql<number>`SUM(${tableReservations.pax})`,
      })
      .from(tableReservations)
      .where(
        and(
          eq(tableReservations.tenantId, tenantId),
          sql`${tableReservations.status} != 'CANCELLED'`,
          inArray(tableReservations.eventId, ids)
        )
      )
      .groupBy(tableReservations.eventId),
  ]);

  const ordersByEvent = new Map(orderAgg.map((r) => [r.eventId, r]));
  const resByEvent = new Map(resAgg.map((r) => [r.eventId, r]));
  // INCASSO col pavimento tavolo (coerente con dashboard e live). `revenue` (ricavo
  // ordini) resta per la media per-ordine.
  const incassoMap = await computeDoneIncassoByEvent(tenantId, ids);

  return closed.map((e) => {
    const o = ordersByEvent.get(e.id);
    const r = resByEvent.get(e.id);
    const ordersDone = Number(o?.ordersDone) || 0;
    const revenue = Number(o?.revenue) || 0;
    return {
      eventId: e.id,
      name: e.name,
      dateStart: e.dateStart,
      reservationsActive: Number(r?.cnt) || 0,
      paxActive: Number(r?.pax) || 0,
      ordersDone,
      revenueCentsDone: incassoMap.get(e.id) ?? 0,
      avgOrderCentsDone: ordersDone > 0 ? Math.round(revenue / ordersDone) : 0,
    };
  });
}

// --- AN1: dashboard LIVE serata aperta (H, 2026-06-15) ---

export type EventLiveSnapshot = {
  /** Tavoli della sede della serata: totale attivi vs stato live corrente. */
  tables: { total: number; free: number; reserved: number; active: number };
  /** Persone sedute ai tavoli ACTIVE (SUM people_count). */
  peopleSeated: number;
  /** Paganti dichiarati ai tavoli ACTIVE (SUM payers_count). */
  payers: number;
  /** Ingressi registrati in cassa: entries PR in stato CHECKED_IN. */
  entrances: { entries: number; pax: number };
  /** Ordini: aperti (BOZZA/INVIATO/LETTO) vs terminati, con ricavi. */
  orders: { open: number; done: number; revenueCentsDone: number; revenueCentsInProgress: number };
  /** Timestamp ISO di generazione (il client lo usa come "ultimo aggiornamento"). */
  generatedAt: string;
};

/**
 * Snapshot LIVE della serata aperta. Pensato per essere ri-fetchato dal client
 * a ogni evento `sync` dello stream SSE serata (riusa `serata-sync-bus` →
 * `/serata-stream`). Tutti gli aggregati sono scoping per (tenant, evento).
 */
export async function getEventLiveSnapshot(
  tenantId: string,
  eventId: string
): Promise<EventLiveSnapshot> {
  const evRows = await db
    .select({ locationId: events.locationId })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.tenantId, tenantId)))
    .limit(1);
  const locationId = evRows[0]?.locationId ?? null;

  // Totale tavoli attivi rilevanti per la serata: anagrafica della sede +
  // tavoli `live_event` creati per questa serata (walk-in con tavolo).
  const totalRows = await db
    .select({ c: sql<number>`COUNT(*)` })
    .from(venueTables)
    .where(
      and(
        eq(venueTables.tenantId, tenantId),
        eq(venueTables.isActive, true),
        sql`(${venueTables.locationId} = ${locationId} OR ${venueTables.createdForEventId} = ${eventId})`
      )
    );
  const total = Number(totalRows[0]?.c) || 0;

  const liveRows = await db
    .select({
      liveStatus: eventTableLive.liveStatus,
      cnt: sql<number>`COUNT(*)`,
      people: sql<number>`SUM(${eventTableLive.peopleCount})`,
      payers: sql<number>`SUM(${eventTableLive.payersCount})`,
    })
    .from(eventTableLive)
    .where(and(eq(eventTableLive.tenantId, tenantId), eq(eventTableLive.eventId, eventId)))
    .groupBy(eventTableLive.liveStatus);

  let active = 0;
  let reserved = 0;
  let peopleSeated = 0;
  let payers = 0;
  for (const r of liveRows) {
    const cnt = Number(r.cnt) || 0;
    if (r.liveStatus === "ACTIVE") {
      active = cnt;
      peopleSeated += Number(r.people) || 0;
      payers += Number(r.payers) || 0;
    } else if (r.liveStatus === "RESERVED") {
      reserved = cnt;
    }
  }
  const free = Math.max(0, total - active - reserved);

  const entryRows = await db
    .select({
      entries: sql<number>`COUNT(*)`,
      pax: sql<number>`SUM(${prListEntries.pax})`,
    })
    .from(prListEntries)
    .where(
      and(
        eq(prListEntries.tenantId, tenantId),
        eq(prListEntries.eventId, eventId),
        eq(prListEntries.status, "CHECKED_IN")
      )
    );

  const orderRows = await db
    .select({ status: eventOrders.status, totalCents: eventOrders.totalCents })
    .from(eventOrders)
    .where(and(eq(eventOrders.tenantId, tenantId), eq(eventOrders.eventId, eventId)));
  let open = 0;
  let done = 0;
  let revenueCentsInProgress = 0;
  for (const o of orderRows) {
    if (o.status === "TERMINATO") {
      done += 1;
    } else if (o.status === "INVIATO" || o.status === "LETTO") {
      open += 1;
      revenueCentsInProgress += o.totalCents;
    } else if (o.status === "BOZZA") {
      open += 1;
    }
  }
  // INCASSO live col pavimento tavolo: pagare un tavolo aggiorna la cifra anche
  // senza ordini terminati. Coerente con dashboard e confronto.
  const incassoMap = await computeDoneIncassoByEvent(tenantId, [eventId]);
  const revenueCentsDone = incassoMap.get(eventId) ?? 0;

  return {
    tables: { total, free, reserved, active },
    peopleSeated,
    payers,
    entrances: {
      entries: Number(entryRows[0]?.entries) || 0,
      pax: Number(entryRows[0]?.pax) || 0,
    },
    orders: { open, done, revenueCentsDone, revenueCentsInProgress },
    generatedAt: new Date().toISOString(),
  };
}

// --- AN2: performance PR (conversione lista + fatturato indotto) ---

export type PrPerformanceRow = {
  /** Nome PR di visualizzazione (nome lista oppure `reservations.pr_name`). */
  prName: string;
  /** Id lista PR se la riga ha un lato-lista; null se solo da prenotazioni. */
  prListId: string | null;
  /** Invitati = entries non REJECTED/CANCELLED (REQUESTED+APPROVED+CHECKED_IN). */
  invitedEntries: number;
  invitedPax: number;
  /** Presenti = entries CHECKED_IN (ingressi registrati). */
  presentEntries: number;
  presentPax: number;
  /** Conversione presenti/invitati in % (pax). null se nessun invitato. */
  conversionPct: number | null;
  /** Prenotazioni attive attribuite al PR via `reservations.pr_name`. */
  reservations: number;
  reservationPax: number;
  /** Fatturato indotto: ordini TERMINATO sulle prenotazioni del PR. */
  ordersDone: number;
  revenueCentsDone: number;
};

const PR_INVITED_STATUSES = new Set(["REQUESTED", "APPROVED", "CHECKED_IN"]);

function prKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * AN2 — Performance PR per serata. Unisce due lati keyati per nome PR:
 *   - lato lista (pr_lists + pr_list_entries): invitati vs presenti → conversione;
 *   - lato prenotazioni (table_reservations.pr_name + ordini TERMINATO):
 *     fatturato indotto dal PR.
 *
 * NB sul modello dati: il collegamento lista↔prenotazioni è SOLO il nome del PR
 * (testo libero). La chiave di merge è il nome normalizzato (trim + lowercase);
 * un PR presente in un solo lato compare comunque con l'altro lato a zero.
 */
export async function getEventPrPerformance(
  tenantId: string,
  eventId: string
): Promise<PrPerformanceRow[]> {
  // Lato lista: una riga per (lista, stato). leftJoin → liste senza entries incluse.
  const listRows = await db
    .select({
      prListId: prLists.id,
      listName: prLists.name,
      status: prListEntries.status,
      cnt: sql<number>`COUNT(${prListEntries.id})`,
      pax: sql<number>`COALESCE(SUM(${prListEntries.pax}), 0)`,
    })
    .from(prLists)
    .leftJoin(prListEntries, eq(prListEntries.prListId, prLists.id))
    .where(and(eq(prLists.tenantId, tenantId), eq(prLists.eventId, eventId)))
    .groupBy(prLists.id, prListEntries.status);

  // Lato prenotazioni: attive (non CANCELLED/NO_SHOW) con pr_name valorizzato.
  const resRows = await db
    .select({
      prName: tableReservations.prName,
      reservations: sql<number>`COUNT(*)`,
      pax: sql<number>`COALESCE(SUM(${tableReservations.pax}), 0)`,
    })
    .from(tableReservations)
    .where(
      and(
        eq(tableReservations.tenantId, tenantId),
        eq(tableReservations.eventId, eventId),
        sql`${tableReservations.prName} IS NOT NULL AND TRIM(${tableReservations.prName}) <> ''`,
        sql`${tableReservations.status} NOT IN ('CANCELLED', 'NO_SHOW')`
      )
    )
    .groupBy(tableReservations.prName);

  // Fatturato indotto: ordini TERMINATO sulle prenotazioni del PR.
  const revRows = await db
    .select({
      prName: tableReservations.prName,
      ordersDone: sql<number>`COUNT(*)`,
      revenue: sql<number>`COALESCE(SUM(${eventOrders.totalCents}), 0)`,
    })
    .from(eventOrders)
    .innerJoin(tableReservations, eq(eventOrders.reservationId, tableReservations.id))
    .where(
      and(
        eq(eventOrders.tenantId, tenantId),
        eq(eventOrders.eventId, eventId),
        eq(eventOrders.status, "TERMINATO"),
        sql`${tableReservations.prName} IS NOT NULL AND TRIM(${tableReservations.prName}) <> ''`
      )
    )
    .groupBy(tableReservations.prName);

  const byKey = new Map<string, PrPerformanceRow>();
  const ensure = (displayName: string): PrPerformanceRow => {
    const key = prKey(displayName);
    let row = byKey.get(key);
    if (!row) {
      row = {
        prName: displayName.trim(),
        prListId: null,
        invitedEntries: 0,
        invitedPax: 0,
        presentEntries: 0,
        presentPax: 0,
        conversionPct: null,
        reservations: 0,
        reservationPax: 0,
        ordersDone: 0,
        revenueCentsDone: 0,
      };
      byKey.set(key, row);
    }
    return row;
  };

  for (const r of listRows) {
    const row = ensure(r.listName);
    row.prListId = row.prListId ?? r.prListId;
    if (r.status === null) continue; // lista senza entries (leftJoin)
    const cnt = Number(r.cnt) || 0;
    const pax = Number(r.pax) || 0;
    if (PR_INVITED_STATUSES.has(r.status)) {
      row.invitedEntries += cnt;
      row.invitedPax += pax;
    }
    if (r.status === "CHECKED_IN") {
      row.presentEntries += cnt;
      row.presentPax += pax;
    }
  }

  for (const r of resRows) {
    if (!r.prName) continue;
    const row = ensure(r.prName);
    row.reservations += Number(r.reservations) || 0;
    row.reservationPax += Number(r.pax) || 0;
  }

  for (const r of revRows) {
    if (!r.prName) continue;
    const row = ensure(r.prName);
    row.ordersDone += Number(r.ordersDone) || 0;
    row.revenueCentsDone += Number(r.revenue) || 0;
  }

  for (const row of byKey.values()) {
    row.conversionPct =
      row.invitedPax > 0 ? Math.round((row.presentPax / row.invitedPax) * 100) : null;
  }

  return [...byKey.values()].sort(
    (a, b) =>
      b.revenueCentsDone - a.revenueCentsDone ||
      b.presentPax - a.presentPax ||
      b.invitedPax - a.invitedPax
  );
}

// --- AN3: performance zone/tavoli (occupazione, top, slot vuoti) ---

export type TablePerformanceRow = {
  venueTableId: string;
  code: string;
  name: string | null;
  reservationsActive: number;
  paxActive: number;
  ordersDone: number;
  revenueCentsDone: number;
};

export type EventTablePerformance = {
  /** Tavoli attivi della sede (+ live_event della serata). */
  totalTables: number;
  /** Tavoli con almeno una prenotazione attiva. */
  reservedTables: number;
  /** Tasso di occupazione in % (reservedTables / totalTables). */
  occupancyPct: number;
  /** Tutti i tavoli con i KPI, ordinati per ricavo poi pax (top performer in testa). */
  tables: TablePerformanceRow[];
  /** Tavoli attivi senza prenotazione attiva (slot vuoti). */
  emptyTables: Array<{ venueTableId: string; code: string; name: string | null }>;
};

/**
 * AN3 — Performance per tavolo della serata. Universo = tavoli attivi della sede
 * dell'evento + eventuali tavoli `live_event` creati per la serata. Il ricavo per
 * tavolo usa il modello a pavimento: max(consumo ordini TERMINATO, prezzo dei
 * paganti che hanno pagato). Gli ordini WALKIN non hanno tavolo e non concorrono.
 */
export async function getEventTablePerformance(
  tenantId: string,
  eventId: string
): Promise<EventTablePerformance> {
  const evRows = await db
    .select({ locationId: events.locationId })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.tenantId, tenantId)))
    .limit(1);
  const locationId = evRows[0]?.locationId ?? null;

  const tableRows = await db
    .select({ id: venueTables.id, code: venueTables.code, name: venueTables.name })
    .from(venueTables)
    .where(
      and(
        eq(venueTables.tenantId, tenantId),
        eq(venueTables.isActive, true),
        sql`(${venueTables.locationId} = ${locationId} OR ${venueTables.createdForEventId} = ${eventId})`
      )
    )
    .orderBy(venueTables.sortOrder, venueTables.code);

  const resAgg = await db
    .select({
      venueTableId: tableReservations.venueTableId,
      cnt: sql<number>`COUNT(*)`,
      pax: sql<number>`COALESCE(SUM(${tableReservations.pax}), 0)`,
    })
    .from(tableReservations)
    .where(
      and(
        eq(tableReservations.tenantId, tenantId),
        eq(tableReservations.eventId, eventId),
        sql`${tableReservations.status} NOT IN ('CANCELLED', 'NO_SHOW')`
      )
    )
    .groupBy(tableReservations.venueTableId);
  const resByTable = new Map(resAgg.map((r) => [r.venueTableId, r]));

  // INCASSO per tavolo col pavimento: si aggrega per PRENOTAZIONE (max(consumo, pavimento
  // pagato)) e si somma sul tavolo. Così la somma per-tavolo torna col totale dashboard.
  const resFull = await db
    .select({
      id: tableReservations.id,
      venueTableId: tableReservations.venueTableId,
      pax: tableReservations.pax,
      paxPricesJson: tableReservations.paxPricesJson,
      paxPaidJson: tableReservations.paxPaidJson,
    })
    .from(tableReservations)
    .where(
      and(
        eq(tableReservations.tenantId, tenantId),
        eq(tableReservations.eventId, eventId),
        sql`${tableReservations.status} NOT IN ('CANCELLED', 'NO_SHOW')`
      )
    );

  const ordByRes = await db
    .select({
      reservationId: eventOrders.reservationId,
      ordersDone: sql<number>`COUNT(*)`,
      revenue: sql<number>`COALESCE(SUM(${eventOrders.totalCents}), 0)`,
    })
    .from(eventOrders)
    .where(
      and(
        eq(eventOrders.tenantId, tenantId),
        eq(eventOrders.eventId, eventId),
        eq(eventOrders.status, "TERMINATO"),
        sql`${eventOrders.reservationId} IS NOT NULL`
      )
    )
    .groupBy(eventOrders.reservationId);
  const ordByResMap = new Map(ordByRes.map((r) => [r.reservationId, r]));

  const incassoByTable = new Map<string, number>();
  const ordersDoneByTable = new Map<string, number>();
  for (const r of resFull) {
    const o = ordByResMap.get(r.id);
    const consumo = Number(o?.revenue) || 0;
    const floor = paidFloorCents(r.paxPricesJson, r.paxPaidJson, r.pax);
    incassoByTable.set(
      r.venueTableId,
      (incassoByTable.get(r.venueTableId) ?? 0) + Math.max(consumo, floor)
    );
    ordersDoneByTable.set(
      r.venueTableId,
      (ordersDoneByTable.get(r.venueTableId) ?? 0) + (Number(o?.ordersDone) || 0)
    );
  }

  const tables: TablePerformanceRow[] = tableRows.map((t) => {
    const res = resByTable.get(t.id);
    return {
      venueTableId: t.id,
      code: t.code,
      name: t.name,
      reservationsActive: Number(res?.cnt) || 0,
      paxActive: Number(res?.pax) || 0,
      ordersDone: ordersDoneByTable.get(t.id) ?? 0,
      revenueCentsDone: incassoByTable.get(t.id) ?? 0,
    };
  });

  const reservedTables = tables.filter((t) => t.reservationsActive > 0).length;
  const totalTables = tables.length;
  const emptyTables = tables
    .filter((t) => t.reservationsActive === 0)
    .map((t) => ({ venueTableId: t.venueTableId, code: t.code, name: t.name }));

  tables.sort(
    (a, b) => b.revenueCentsDone - a.revenueCentsDone || b.paxActive - a.paxActive
  );

  return {
    totalTables,
    reservedTables,
    occupancyPct: totalTables > 0 ? Math.round((reservedTables / totalTables) * 100) : 0,
    tables,
    emptyTables,
  };
}

// --- AN4: statistiche ordini (tempi, volumi per ora, % cancellazioni) ---

export type OrdersHourBucket = {
  /** Ora UTC "HH" della creazione ordine. */
  hour: string;
  orders: number;
  ordersDone: number;
  revenueCentsDone: number;
};

export type EventOrdersStats = {
  total: number;
  done: number;
  cancelled: number;
  /** % ordini ANNULLATO su totale. */
  cancellationPct: number;
  /** Tempo medio BOZZA→TERMINATO in secondi (created_at→status_changed_at). null se 0 terminati. */
  avgFulfillmentSeconds: number | null;
  /** Volumi per ora di creazione (UTC), ordinati per ora crescente. */
  byHour: OrdersHourBucket[];
};

/**
 * AN4 — Statistiche operative ordini serata: tempo medio di evasione
 * (creazione → terminazione), distribuzione oraria dei volumi e tasso di
 * cancellazione. Aggregato in JS sui (pochi) ordini della serata.
 */
export async function getEventOrdersStats(
  tenantId: string,
  eventId: string
): Promise<EventOrdersStats> {
  const rows = await db
    .select({
      status: eventOrders.status,
      totalCents: eventOrders.totalCents,
      createdAt: eventOrders.createdAt,
      statusChangedAt: eventOrders.statusChangedAt,
    })
    .from(eventOrders)
    .where(and(eq(eventOrders.tenantId, tenantId), eq(eventOrders.eventId, eventId)));

  let done = 0;
  let cancelled = 0;
  let fulfillmentSecondsSum = 0;
  let fulfillmentCount = 0;
  const byHour = new Map<string, OrdersHourBucket>();

  for (const o of rows) {
    const hour = typeof o.createdAt === "string" ? hourKeyRome(o.createdAt) : "??";
    const bucket =
      byHour.get(hour) ?? { hour, orders: 0, ordersDone: 0, revenueCentsDone: 0 };
    bucket.orders += 1;

    if (o.status === "TERMINATO") {
      done += 1;
      bucket.ordersDone += 1;
      bucket.revenueCentsDone += o.totalCents;
      if (o.statusChangedAt) {
        const delta =
          (new Date(o.statusChangedAt).getTime() - new Date(o.createdAt).getTime()) / 1000;
        if (Number.isFinite(delta) && delta >= 0) {
          fulfillmentSecondsSum += delta;
          fulfillmentCount += 1;
        }
      }
    } else if (o.status === "ANNULLATO") {
      cancelled += 1;
    }
    byHour.set(hour, bucket);
  }

  const total = rows.length;
  return {
    total,
    done,
    cancelled,
    cancellationPct: total > 0 ? Math.round((cancelled / total) * 100) : 0,
    avgFulfillmentSeconds:
      fulfillmentCount > 0 ? Math.round(fulfillmentSecondsSum / fulfillmentCount) : null,
    byHour: [...byHour.values()].sort((a, b) => a.hour.localeCompare(b.hour)),
  };
}

// --- AN5: consumi magazzino della serata (da stock_movements ORDER_CONSUMED) ---

export type ConsumptionByZone = {
  zoneId: string;
  zoneName: string;
  quantity: number;
  distinctProducts: number;
};

export type ConsumptionByProduct = {
  productId: string;
  name: string;
  quantity: number;
};

export type EventConsumptionStats = {
  totalQuantity: number;
  byZone: ConsumptionByZone[];
  byProduct: ConsumptionByProduct[];
};

/**
 * AN5 — Consumi della serata da `stock_movements` (ORDER_CONSUMED), scopati
 * all'evento via join su `event_orders` (source_id = order id). I movimenti
 * ORDER_CONSUMED nascono solo alla terminazione ordine (markOrderDone), quindi
 * sono già coerenti con la semantica "consumo = TERMINATO".
 */
export async function getEventConsumptionStats(
  tenantId: string,
  eventId: string
): Promise<EventConsumptionStats> {
  const consumedFilter = and(
    eq(stockMovements.tenantId, tenantId),
    eq(stockMovements.type, "ORDER_CONSUMED"),
    eq(stockMovements.sourceType, "event_order"),
    eq(eventOrders.eventId, eventId)
  );

  const byZoneRows = await db
    .select({
      zoneId: stockMovements.fromZoneId,
      zoneName: warehouseZones.name,
      quantity: sql<number>`SUM(${stockMovements.quantity})`,
      distinctProducts: sql<number>`COUNT(DISTINCT ${stockMovements.productId})`,
    })
    .from(stockMovements)
    .innerJoin(eventOrders, eq(stockMovements.sourceId, eventOrders.id))
    .leftJoin(warehouseZones, eq(stockMovements.fromZoneId, warehouseZones.id))
    .where(consumedFilter)
    .groupBy(stockMovements.fromZoneId)
    .orderBy(sql`SUM(${stockMovements.quantity}) DESC`);

  const byProductRows = await db
    .select({
      productId: stockMovements.productId,
      name: sql<string | null>`MAX(${products.name})`,
      quantity: sql<number>`SUM(${stockMovements.quantity})`,
    })
    .from(stockMovements)
    .innerJoin(eventOrders, eq(stockMovements.sourceId, eventOrders.id))
    .leftJoin(products, eq(stockMovements.productId, products.id))
    .where(consumedFilter)
    .groupBy(stockMovements.productId)
    .orderBy(sql`SUM(${stockMovements.quantity}) DESC`);

  const byProduct = byProductRows.map((r) => ({
    productId: r.productId,
    name: r.name ?? "Prodotto rimosso",
    quantity: Number(r.quantity) || 0,
  }));

  return {
    totalQuantity: byProduct.reduce((acc, p) => acc + p.quantity, 0),
    byZone: byZoneRows.map((z) => ({
      zoneId: z.zoneId ?? "—",
      zoneName: z.zoneName ?? "Zona rimossa",
      quantity: Number(z.quantity) || 0,
      distinctProducts: Number(z.distinctProducts) || 0,
    })),
    byProduct,
  };
}
