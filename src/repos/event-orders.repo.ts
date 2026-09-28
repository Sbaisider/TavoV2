import "server-only";
import { db, sqliteDb } from "@/db";
import { eventOrders, tableReservations, users, venueTables } from "@/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import type { EventOrder } from "@/db/schema";

/**
 * Riga ordine + join opzionali. `reservationGuestName` e `venueTableCode` sono
 * null per i walk-in (orderType='WALKIN', reservationId=null) — la UI mostra
 * un placeholder tipo "Walk-in" / "—" per quei casi.
 */
export type EventOrderListRow = EventOrder & {
  creatorDisplayName: string;
  reservationGuestName: string | null;
  venueTableCode: string | null;
};

export async function listByTenantAndEventId(
  tenantId: string,
  eventId: string,
  opts: { reservationId?: string } = {}
): Promise<EventOrderListRow[]> {
  // LEFT JOIN su tableReservations + venueTables: i walk-in non hanno reservation,
  // quindi i campi guestName/venueTableCode arrivano come NULL.
  // Step Ondata 2A (2026-06-01): opzionale filtro reservationId per la lista
  // "ordini di questo tavolo" mostrata in TableOrdersListModal.
  const conditions = [eq(eventOrders.tenantId, tenantId), eq(eventOrders.eventId, eventId)];
  if (opts.reservationId) {
    conditions.push(eq(eventOrders.reservationId, opts.reservationId));
  }
  const rows = await db
    .select({
      id: eventOrders.id,
      tenantId: eventOrders.tenantId,
      eventId: eventOrders.eventId,
      reservationId: eventOrders.reservationId,
      orderType: eventOrders.orderType,
      createdByUserId: eventOrders.createdByUserId,
      sourceUi: eventOrders.sourceUi,
      status: eventOrders.status,
      zoneId: eventOrders.zoneId,
      version: eventOrders.version,
      totalCents: eventOrders.totalCents,
      overBudget: eventOrders.overBudget,
      overBudgetCents: eventOrders.overBudgetCents,
      statusChangedAt: eventOrders.statusChangedAt,
      statusChangedByUserId: eventOrders.statusChangedByUserId,
      cancelledReason: eventOrders.cancelledReason,
      createdAt: eventOrders.createdAt,
      updatedAt: eventOrders.updatedAt,
      creatorDisplayName: users.displayName,
      reservationGuestName: tableReservations.guestName,
      venueTableCode: venueTables.code,
    })
    .from(eventOrders)
    .innerJoin(users, eq(eventOrders.createdByUserId, users.id))
    .leftJoin(tableReservations, eq(eventOrders.reservationId, tableReservations.id))
    .leftJoin(venueTables, eq(tableReservations.venueTableId, venueTables.id))
    .where(and(...conditions))
    .orderBy(desc(eventOrders.createdAt));

  return rows;
}

/**
 * Conta gli ordini per ogni reservation_id di un evento. Usata in serata detail page
 * per popolare il badge contatore sui bottoni "Ordini (N)" delle prenotazioni.
 * Esclude walk-in (reservation_id IS NULL).
 */
export async function countByEventGroupedByReservation(
  tenantId: string,
  eventId: string
): Promise<Map<string, number>> {
  const rows = await db
    .select({
      reservationId: eventOrders.reservationId,
      cnt: sql<number>`COUNT(*)`,
    })
    .from(eventOrders)
    .where(
      and(
        eq(eventOrders.tenantId, tenantId),
        eq(eventOrders.eventId, eventId),
        sql`${eventOrders.reservationId} IS NOT NULL`
      )
    )
    .groupBy(eventOrders.reservationId);
  const map = new Map<string, number>();
  for (const r of rows) {
    if (r.reservationId) map.set(r.reservationId, Number(r.cnt) || 0);
  }
  return map;
}

/**
 * Somma i totali (total_cents) degli ordini COMMITTATI per ogni reservation_id di un
 * evento — status INVIATO/LETTO/TERMINATO. Esclude BOZZA (non ancora inviati) e ANNULLATO
 * (non operativi). Usata per mostrare il consumato reale sulla card prenotazione.
 * Esclude walk-in (reservation_id IS NULL).
 */
export async function sumCommittedTotalsByEventGroupedByReservation(
  tenantId: string,
  eventId: string
): Promise<Map<string, number>> {
  const rows = await db
    .select({
      reservationId: eventOrders.reservationId,
      total: sql<number>`COALESCE(SUM(${eventOrders.totalCents}), 0)`,
    })
    .from(eventOrders)
    .where(
      and(
        eq(eventOrders.tenantId, tenantId),
        eq(eventOrders.eventId, eventId),
        sql`${eventOrders.reservationId} IS NOT NULL`,
        sql`${eventOrders.status} IN ('INVIATO', 'LETTO', 'TERMINATO')`
      )
    )
    .groupBy(eventOrders.reservationId);
  const map = new Map<string, number>();
  for (const r of rows) {
    if (r.reservationId) map.set(r.reservationId, Number(r.total) || 0);
  }
  return map;
}

export async function findBozzaByReservationId(reservationId: string): Promise<EventOrder | null> {
  const rows = await db
    .select()
    .from(eventOrders)
    .where(and(eq(eventOrders.reservationId, reservationId), eq(eventOrders.status, "BOZZA")))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertEventOrder(row: {
  id: string;
  tenantId: string;
  eventId: string;
  /** null per walk-in (orderType='WALKIN'). Il CHECK constraint DB enforce l'invariante. */
  reservationId: string | null;
  /** Default 'TABLE' per back-compat con i chiamanti esistenti. */
  orderType?: "TABLE" | "WALKIN";
  createdByUserId: string;
  sourceUi: EventOrder["sourceUi"];
  createdAt: string;
  updatedAt: string;
}): Promise<void> {
  await db.insert(eventOrders).values({
    id: row.id,
    tenantId: row.tenantId,
    eventId: row.eventId,
    reservationId: row.reservationId,
    orderType: row.orderType ?? "TABLE",
    createdByUserId: row.createdByUserId,
    sourceUi: row.sourceUi,
    status: "BOZZA",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

// --- READ ---

export async function getById(id: string): Promise<EventOrder | null> {
  const row = await db.query.eventOrders.findFirst({
    where: eq(eventOrders.id, id),
  });
  return row ?? null;
}

// --- WRITE sync (raw SQL, optimistic concurrency) ---
// Tutte le mutazioni client-side passano per qui dentro `sqliteDb.transaction(() => {...})`
// del service. Le UPDATE controllano `WHERE id=? AND version=?` per garantire
// optimistic concurrency. Ritornano `boolean` per indicare se la riga ha
// matchato (false → 409 Conflict lato service).

/**
 * UPDATE optimistic della zona dell'ordine (solo in BOZZA).
 * Incrementa version e aggiorna updated_at.
 */
export function updateZoneIdSync(args: {
  id: string;
  zoneId: string;
  expectedVersion: number;
  updatedAt: string;
}): boolean {
  const result = sqliteDb
    .prepare(
      `UPDATE event_orders
         SET zone_id = ?, version = version + 1, updated_at = ?
       WHERE id = ? AND version = ?`
    )
    .run(args.zoneId, args.updatedAt, args.id, args.expectedVersion);
  return result.changes > 0;
}

/**
 * Aggiorna total_cents e incrementa version (chiamato dentro la transazione
 * dopo INSERT/UPDATE/DELETE su event_order_items). Optimistic concurrency.
 */
export function updateTotalAndBumpVersionSync(args: {
  id: string;
  totalCents: number;
  expectedVersion: number;
  updatedAt: string;
}): boolean {
  const result = sqliteDb
    .prepare(
      `UPDATE event_orders
         SET total_cents = ?, version = version + 1, updated_at = ?
       WHERE id = ? AND version = ?`
    )
    .run(args.totalCents, args.updatedAt, args.id, args.expectedVersion);
  return result.changes > 0;
}

/**
 * Cleanup a chiusura serata (spec amendment 2026-05-18 W2): le bozze walk-in
 * non inviate sono volatili e vengono eliminate quando la serata chiude.
 * Le bozze TABLE invece restano (spec §10: lo snapshot storico conserva lo
 * status effettivo alla chiusura, BOZZA inclusa). Ritorna il numero di bozze
 * eliminate. event_order_items ha ON DELETE CASCADE su order_id.
 */
export function deleteWalkinDraftsByEventSync(eventId: string): number {
  const result = sqliteDb
    .prepare(
      `DELETE FROM event_orders
       WHERE event_id = ? AND order_type = 'WALKIN' AND status = 'BOZZA'`
    )
    .run(eventId);
  return result.changes;
}

/**
 * Transizione di stato con audit. Optimistic concurrency.
 * `cancelledReason` viene scritto solo se newStatus === 'ANNULLATO'.
 */
export function updateStatusSync(args: {
  id: string;
  newStatus: EventOrder["status"];
  expectedVersion: number;
  actorUserId: string;
  updatedAt: string;
  cancelledReason?: string | null;
}): boolean {
  const isCancel = args.newStatus === "ANNULLATO";
  const result = sqliteDb
    .prepare(
      `UPDATE event_orders
         SET status = ?,
             status_changed_at = ?,
             status_changed_by_user_id = ?,
             cancelled_reason = ?,
             version = version + 1,
             updated_at = ?
       WHERE id = ? AND version = ?`
    )
    .run(
      args.newStatus,
      args.updatedAt,
      args.actorUserId,
      isCancel ? args.cancelledReason ?? null : null,
      args.updatedAt,
      args.id,
      args.expectedVersion
    );
  return result.changes > 0;
}
