import "server-only";
import { db, sqliteDb } from "@/db";
import { eventOrderItems } from "@/db/schema";
import { eq, asc, sql } from "drizzle-orm";
import type { EventOrderItem } from "@/db/schema";

/**
 * Repo per `event_order_items`. Righe dell'ordine con snapshot di nome/prezzo
 * congelati all'aggiunta della riga (decisione 2026-05-17, vedi cambusa-spec).
 *
 * Pattern transazionale: le mutazioni sulle righe vanno avvolte in
 * `sqliteDb.transaction(() => { ... })` SINCRONA (better-sqlite3 requirement)
 * insieme all'`UPDATE event_orders SET total_cents=..., version=version+1`.
 * Le funzioni di questo repo sono async (Drizzle) per le READ, e sync raw SQL
 * per le WRITE che devono partecipare a una transazione lato service.
 */

// --- READ ---

export async function listByOrderId(orderId: string): Promise<EventOrderItem[]> {
  return db
    .select()
    .from(eventOrderItems)
    .where(eq(eventOrderItems.orderId, orderId))
    .orderBy(asc(eventOrderItems.createdAt));
}

export async function getById(id: string): Promise<EventOrderItem | null> {
  const rows = await db.query.eventOrderItems.findFirst({
    where: eq(eventOrderItems.id, id),
  });
  return rows ?? null;
}

/**
 * Somma `quantity * unit_price_cents_snapshot` di tutte le righe di un ordine.
 * Usato per ricalcolare `event_orders.total_cents` dopo ogni mutazione riga.
 * Letta async perché chiamata fuori transazione (il valore va poi passato
 * all'UPDATE sincrono dentro la transazione).
 */
export async function computeTotalCentsByOrderId(orderId: string): Promise<number> {
  const result = await db
    .select({
      total: sql<number>`COALESCE(SUM(${eventOrderItems.quantity} * ${eventOrderItems.unitPriceCentsSnapshot}), 0)`,
    })
    .from(eventOrderItems)
    .where(eq(eventOrderItems.orderId, orderId));
  return Number(result[0]?.total ?? 0);
}

// --- WRITE async (per chiamate fuori transazione) ---

export async function insertItem(row: {
  id: string;
  orderId: string;
  productId: string;
  nameSnapshot: string;
  unitPriceCentsSnapshot: number;
  quantity: number;
  notes: string | null;
  createdAt: string;
}): Promise<void> {
  await db.insert(eventOrderItems).values(row);
}

export async function updateItem(
  id: string,
  patch: { quantity?: number; notes?: string | null }
): Promise<void> {
  const fields: Record<string, unknown> = {};
  if (patch.quantity !== undefined) fields.quantity = patch.quantity;
  if (patch.notes !== undefined) fields.notes = patch.notes;
  if (Object.keys(fields).length === 0) return;
  await db.update(eventOrderItems).set(fields).where(eq(eventOrderItems.id, id));
}

export async function deleteItem(id: string): Promise<void> {
  await db.delete(eventOrderItems).where(eq(eventOrderItems.id, id));
}

// --- WRITE sync (raw SQL via better-sqlite3) ---
// Usate dentro `sqliteDb.transaction(() => { ... })` lato service per garantire
// atomicità con l'UPDATE su `event_orders` (version + total_cents).

export function insertItemSync(row: {
  id: string;
  orderId: string;
  productId: string;
  nameSnapshot: string;
  unitPriceCentsSnapshot: number;
  quantity: number;
  notes: string | null;
  createdAt: string;
}): void {
  sqliteDb
    .prepare(
      `INSERT INTO event_order_items
        (id, order_id, product_id, name_snapshot, unit_price_cents_snapshot, quantity, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      row.id,
      row.orderId,
      row.productId,
      row.nameSnapshot,
      row.unitPriceCentsSnapshot,
      row.quantity,
      row.notes,
      row.createdAt
    );
}

export function updateItemSync(
  id: string,
  patch: { quantity?: number; notes?: string | null }
): void {
  const setParts: string[] = [];
  const params: Array<string | number | null> = [];
  if (patch.quantity !== undefined) {
    setParts.push("quantity = ?");
    params.push(patch.quantity);
  }
  if (patch.notes !== undefined) {
    setParts.push("notes = ?");
    params.push(patch.notes);
  }
  if (setParts.length === 0) return;
  params.push(id);
  sqliteDb
    .prepare(`UPDATE event_order_items SET ${setParts.join(", ")} WHERE id = ?`)
    .run(...params);
}

export function deleteItemSync(id: string): void {
  sqliteDb.prepare(`DELETE FROM event_order_items WHERE id = ?`).run(id);
}

/**
 * Ricalcola `SUM(quantity * unit_price_cents_snapshot)` per un ordine in modo
 * sincrono. Da chiamare dentro la transazione per ottenere il nuovo
 * total_cents da scrivere su event_orders.
 */
export function computeTotalCentsByOrderIdSync(orderId: string): number {
  const row = sqliteDb
    .prepare(
      `SELECT COALESCE(SUM(quantity * unit_price_cents_snapshot), 0) AS total
       FROM event_order_items
       WHERE order_id = ?`
    )
    .get(orderId) as { total: number } | undefined;
  return Number(row?.total ?? 0);
}
