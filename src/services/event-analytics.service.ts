import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  eventOrderItems,
  eventOrders,
  events,
  tableReservations,
  warehouseZones,
} from "@/db/schema";

/**
 * Analytics di serata (F7 v1, 2026-06-12). Aggregati read-only su dati già
 * esistenti: prenotazioni, ordini e righe ordine della singola serata.
 *
 * Semantica ricavi:
 *   - revenueCentsDone       = somma total_cents degli ordini TERMINATO (consumato davvero)
 *   - revenueCentsInProgress = somma total_cents di INVIATO + LETTO (impegnato, non ancora chiuso)
 *   - le BOZZA e gli ANNULLATO non contano mai come ricavo.
 * Top prodotti e breakdown zone usano SOLO ordini TERMINATO, coerenti con il
 * consumo fisico dello stock (markOrderDone).
 */

export type EventAnalytics = {
  reservations: {
    total: number;
    active: number;
    cancelled: number;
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

export async function getEventAnalytics(
  tenantId: string,
  eventId: string
): Promise<EventAnalytics> {
  // 1. Prenotazioni: aggregato in JS (cardinalità bassa per serata).
  const resRows = await db
    .select({ status: tableReservations.status, pax: tableReservations.pax })
    .from(tableReservations)
    .where(and(eq(tableReservations.tenantId, tenantId), eq(tableReservations.eventId, eventId)));

  const reservations = {
    total: resRows.length,
    active: 0,
    cancelled: 0,
    paxTotal: 0,
    paxActive: 0,
  };
  for (const r of resRows) {
    reservations.paxTotal += r.pax;
    if (r.status === "CANCELLED") {
      reservations.cancelled += 1;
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
    .where(and(eq(eventOrders.tenantId, tenantId), eq(eventOrders.eventId, eventId)));

  const byStatus: Record<string, number> = {};
  let tableCount = 0;
  let walkinCount = 0;
  let revenueCentsDone = 0;
  let revenueCentsInProgress = 0;
  let doneCount = 0;
  for (const o of orderRows) {
    byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
    if (o.orderType === "WALKIN") walkinCount += 1;
    else tableCount += 1;
    if (o.status === "TERMINATO") {
      revenueCentsDone += o.totalCents;
      doneCount += 1;
    } else if (REVENUE_IN_PROGRESS_STATUSES.has(o.status)) {
      revenueCentsInProgress += o.totalCents;
    }
  }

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
        eq(eventOrders.eventId, eventId),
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
        eq(eventOrders.eventId, eventId),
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
      avgOrderCentsDone: doneCount > 0 ? Math.round(revenueCentsDone / doneCount) : 0,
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
 * Stessa semantica ricavi di getEventAnalytics: solo ordini TERMINATO.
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
      revenueCentsDone: revenue,
      avgOrderCentsDone: ordersDone > 0 ? Math.round(revenue / ordersDone) : 0,
    };
  });
}
