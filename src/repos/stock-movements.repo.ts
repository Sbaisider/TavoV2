import "server-only";
import { sqliteDb } from "@/db";
import type { StockMovementType, StockMovementReason } from "@/db/schema";

/**
 * Repo per `stock_movements` — feed storico dei cambiamenti netti allo stock fisico.
 *
 * Pattern usato:
 * - **insertSync**: raw SQL via better-sqlite3, per uso DENTRO una transazione SYNC
 *   (es. transferBetweenZones, addStockToZone, markOrderDone, adjustStock).
 *   NON usare via async/Drizzle: deve girare nella stessa transazione della mutazione
 *   sullo stock, per atomicità.
 * - **listByTenantWithFilters**: async, per la pagina UI "Movimenti". JOIN con
 *   products, warehouse_zones (alias from/to), users per mostrare etichette leggibili.
 *
 * I CHECK CONSTRAINT a livello DB garantiscono coerenza dei campi from/to in base al type:
 *   - LOAD            : from=NULL, to=NOT NULL
 *   - TRANSFER        : entrambi NOT NULL e diversi
 *   - ORDER_CONSUMED  : from=NOT NULL, to=NULL
 *   - ADJUSTMENT      : esattamente uno dei due NOT NULL
 *
 * Se il caller passa argomenti incoerenti il CHECK fallisce a livello SQLite con
 * `SqliteError: CHECK constraint failed` → la transazione viene rollbackata.
 */

export type InsertStockMovementArgs = {
  tenantId: string;
  type: StockMovementType;
  productId: string;
  fromZoneId: string | null;
  toZoneId: string | null;
  quantity: number;
  reason?: StockMovementReason | null;
  note?: string | null;
  sourceType?: "stock_load" | "event_order" | null;
  sourceId?: string | null;
  actorUserId: string;
  createdAt: string;
};

/**
 * Inserisce una riga di movimento. Sync, usata dentro `sqliteDb.transaction(() => {...})`
 * o standalone. Genera `id` UUID v4 internamente.
 */
export function insertSync(args: InsertStockMovementArgs): { id: string } {
  const id = crypto.randomUUID();
  sqliteDb
    .prepare(
      `INSERT INTO stock_movements
         (id, tenant_id, type, product_id, from_zone_id, to_zone_id,
          quantity, reason, note, source_type, source_id, actor_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      args.tenantId,
      args.type,
      args.productId,
      args.fromZoneId,
      args.toZoneId,
      args.quantity,
      args.reason ?? null,
      args.note ?? null,
      args.sourceType ?? null,
      args.sourceId ?? null,
      args.actorUserId,
      args.createdAt
    );
  return { id };
}

/** Filtri opzionali per la lista (tutti AND insieme). */
export type ListMovementsFilters = {
  /** Filtra per prodotto specifico. */
  productId?: string;
  /**
   * Filtra per zona: matcha sia from_zone_id sia to_zone_id (per non perdere
   * trasferimenti dove la zona è coinvolta come origine O destinazione).
   */
  zoneId?: string;
  /** Filtra per tipo di movimento. */
  type?: StockMovementType;
  /** ISO date string "YYYY-MM-DD" — inclusivo. */
  dateFrom?: string;
  /** ISO date string "YYYY-MM-DD" — inclusivo (fino a 23:59:59 di quel giorno). */
  dateTo?: string;
};

/** Riga restituita alla UI, denormalizzata coi nomi (no foreign id-only). */
export type MovementListRow = {
  id: string;
  type: StockMovementType;
  productId: string;
  productName: string;
  productVolumeLabel: string | null;
  fromZoneId: string | null;
  fromZoneName: string | null;
  fromZoneIsMain: boolean;
  toZoneId: string | null;
  toZoneName: string | null;
  toZoneIsMain: boolean;
  quantity: number;
  reason: StockMovementReason | null;
  note: string | null;
  sourceType: "stock_load" | "event_order" | null;
  sourceId: string | null;
  actorUserId: string;
  actorDisplayName: string;
  createdAt: string;
};

/**
 * Lista movimenti del tenant con filtri opzionali. Ordinato per `created_at DESC`,
 * limit 500 (volumi feed un singolo locale sono nell'ordine delle migliaia/mese:
 * la paginazione vera arriverà se serve).
 *
 * JOIN per arricchire ogni riga con nomi leggibili.
 */
export async function listByTenantWithFilters(
  tenantId: string,
  filters: ListMovementsFilters = {}
): Promise<MovementListRow[]> {
  const conditions: string[] = ["sm.tenant_id = ?"];
  const params: unknown[] = [tenantId];

  if (filters.productId) {
    conditions.push("sm.product_id = ?");
    params.push(filters.productId);
  }
  if (filters.zoneId) {
    conditions.push("(sm.from_zone_id = ? OR sm.to_zone_id = ?)");
    params.push(filters.zoneId, filters.zoneId);
  }
  if (filters.type) {
    conditions.push("sm.type = ?");
    params.push(filters.type);
  }
  if (filters.dateFrom) {
    conditions.push("sm.created_at >= ?");
    params.push(`${filters.dateFrom}T00:00:00.000Z`);
  }
  if (filters.dateTo) {
    conditions.push("sm.created_at <= ?");
    params.push(`${filters.dateTo}T23:59:59.999Z`);
  }

  const where = conditions.join(" AND ");

  const sql = `
    SELECT
      sm.id,
      sm.type,
      sm.product_id          AS productId,
      p.name                 AS productName,
      p.volume_label         AS productVolumeLabel,
      sm.from_zone_id        AS fromZoneId,
      wz_from.name           AS fromZoneName,
      wz_from.is_main_warehouse AS fromZoneIsMain,
      sm.to_zone_id          AS toZoneId,
      wz_to.name             AS toZoneName,
      wz_to.is_main_warehouse AS toZoneIsMain,
      sm.quantity,
      sm.reason,
      sm.note,
      sm.source_type         AS sourceType,
      sm.source_id           AS sourceId,
      sm.actor_user_id       AS actorUserId,
      u.display_name         AS actorDisplayName,
      sm.created_at          AS createdAt
    FROM stock_movements sm
    INNER JOIN products p          ON p.id = sm.product_id
    LEFT  JOIN warehouse_zones wz_from ON wz_from.id = sm.from_zone_id
    LEFT  JOIN warehouse_zones wz_to   ON wz_to.id   = sm.to_zone_id
    LEFT  JOIN users u             ON u.id = sm.actor_user_id
    WHERE ${where}
    ORDER BY sm.created_at DESC
    LIMIT 500
  `;

  const rows = sqliteDb.prepare(sql).all(...params) as Array<{
    id: string;
    type: StockMovementType;
    productId: string;
    productName: string;
    productVolumeLabel: string | null;
    fromZoneId: string | null;
    fromZoneName: string | null;
    fromZoneIsMain: number | null;
    toZoneId: string | null;
    toZoneName: string | null;
    toZoneIsMain: number | null;
    quantity: number;
    reason: StockMovementReason | null;
    note: string | null;
    sourceType: "stock_load" | "event_order" | null;
    sourceId: string | null;
    actorUserId: string;
    actorDisplayName: string | null;
    createdAt: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    productId: r.productId,
    productName: r.productName,
    productVolumeLabel: r.productVolumeLabel,
    fromZoneId: r.fromZoneId,
    fromZoneName: r.fromZoneName,
    fromZoneIsMain: r.fromZoneIsMain === 1,
    toZoneId: r.toZoneId,
    toZoneName: r.toZoneName,
    toZoneIsMain: r.toZoneIsMain === 1,
    quantity: r.quantity,
    reason: r.reason,
    note: r.note,
    sourceType: r.sourceType,
    sourceId: r.sourceId,
    actorUserId: r.actorUserId,
    actorDisplayName: r.actorDisplayName ?? "—",
    createdAt: r.createdAt,
  }));
}
