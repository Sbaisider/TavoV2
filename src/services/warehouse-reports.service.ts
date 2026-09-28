import "server-only";
import { sqliteDb } from "@/db";

/**
 * Reportistica Magazzino — Step 19 (2026-06-01).
 *
 * 3 viste aggregate sui dati canonici (`stock_movements` + `warehouse_stock` +
 * `products`):
 *
 *  - **getConsumptionByPeriod**: cosa è stato consumato (ordini TERMINATO) in un
 *    intervallo, raggruppato per periodo (day | week | month) e prodotto. Base
 *    per decidere riordini ("nelle ultime 4 settimane ho venduto 240 Red Bull").
 *
 *  - **getSlowMovers**: prodotti con scorta a stock ma senza consumi da N giorni.
 *    Aiuta a identificare giacenze morte (es. "Amaro Lucano: 12 bottiglie, mai
 *    venduto negli ultimi 90 giorni"). Mostra `last_sold_at` (null = mai venduto).
 *
 *  - **getInventoryValue**: valore patrimoniale dello stock fisico in giacenza.
 *    `SUM(quantity * default_price_cents)` per zona + totale tenant.
 *
 * Tutte le query sono RAW SQL via better-sqlite3 per restare consistenti col resto
 * del modulo Warehouse e poter fare aggregazioni complesse senza torcere Drizzle.
 *
 * Niente migration DB: tutti i dati arrivano da tabelle esistenti.
 */

// =====================================================================
// 1. CONSUMPTION BY PERIOD
// =====================================================================

export type ConsumptionPeriod = "day" | "week" | "month";

export type ConsumptionRow = {
  /** Chiave del periodo: "YYYY-MM-DD" per day, "YYYY-Wnn" per week, "YYYY-MM" per month. */
  periodKey: string;
  productId: string;
  productName: string;
  productVolumeLabel: string | null;
  /** Pezzi consumati nel periodo. */
  quantity: number;
  /**
   * Revenue stimata: `quantity * products.default_price_cents`. Centesimi.
   * Non riflette il prezzo reale di vendita riga-per-riga (per quello servono gli
   * snapshot in event_order_items); è una stima a partire dal listino corrente.
   */
  revenueCentsEstimated: number;
};

/**
 * Aggrega i movimenti ORDER_CONSUMED nell'intervallo [from, to] (incluso),
 * raggruppando per periodo e prodotto. Ordinato per periodo DESC, poi quantità DESC.
 */
export async function getConsumptionByPeriod(
  tenantId: string,
  opts: {
    /** ISO date "YYYY-MM-DD" inclusivo (default: 30 giorni fa). */
    from?: string;
    /** ISO date "YYYY-MM-DD" inclusivo (default: oggi). */
    to?: string;
    /** Raggruppa per giorno/settimana/mese. Default: "day". */
    groupBy?: ConsumptionPeriod;
    /** Se valorizzato, filtra a un singolo prodotto. */
    productId?: string;
  } = {}
): Promise<ConsumptionRow[]> {
  const today = new Date();
  const todayKey = today.toISOString().slice(0, 10);
  const monthAgo = new Date(today.getTime() - 30 * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);

  const from = opts.from && /^\d{4}-\d{2}-\d{2}$/.test(opts.from) ? opts.from : monthAgo;
  const to = opts.to && /^\d{4}-\d{2}-\d{2}$/.test(opts.to) ? opts.to : todayKey;
  const groupBy: ConsumptionPeriod =
    opts.groupBy === "week" || opts.groupBy === "month" ? opts.groupBy : "day";

  // SQLite strftime per period_key. Week usa il formato ISO settimana corrente del DB
  // (week of year %W = lunedì come primo giorno della settimana, OK per IT).
  const periodExpr =
    groupBy === "month"
      ? `strftime('%Y-%m', sm.created_at)`
      : groupBy === "week"
        ? `strftime('%Y-W%W', sm.created_at)`
        : `strftime('%Y-%m-%d', sm.created_at)`;

  const productFilter = opts.productId ? "AND sm.product_id = ?" : "";
  const params: unknown[] = [tenantId, `${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`];
  if (opts.productId) params.push(opts.productId);

  const sql = `
    SELECT
      ${periodExpr}              AS periodKey,
      sm.product_id              AS productId,
      p.name                     AS productName,
      p.volume_label             AS productVolumeLabel,
      SUM(sm.quantity)           AS quantity,
      SUM(sm.quantity * COALESCE(p.default_price_cents, 0)) AS revenueCentsEstimated
    FROM stock_movements sm
    INNER JOIN products p ON p.id = sm.product_id
    WHERE sm.tenant_id = ?
      AND sm.type = 'ORDER_CONSUMED'
      AND sm.created_at >= ?
      AND sm.created_at <= ?
      ${productFilter}
    GROUP BY periodKey, sm.product_id, p.name, p.volume_label
    ORDER BY periodKey DESC, quantity DESC
    LIMIT 2000
  `;

  const rows = sqliteDb.prepare(sql).all(...params) as Array<{
    periodKey: string;
    productId: string;
    productName: string;
    productVolumeLabel: string | null;
    quantity: number;
    revenueCentsEstimated: number;
  }>;

  return rows.map((r) => ({
    periodKey: r.periodKey,
    productId: r.productId,
    productName: r.productName,
    productVolumeLabel: r.productVolumeLabel,
    quantity: Number(r.quantity) || 0,
    revenueCentsEstimated: Number(r.revenueCentsEstimated) || 0,
  }));
}

// =====================================================================
// 2. SLOW MOVERS
// =====================================================================

export type SlowMoverRow = {
  productId: string;
  productName: string;
  productVolumeLabel: string | null;
  productCategory: string;
  /** Pezzi totali ancora in stock (somma su tutte le zone). */
  stockTotal: number;
  /** Valore della giacenza in centesimi. */
  stockValueCents: number;
  /**
   * Ultima vendita (movimento ORDER_CONSUMED) — ISO datetime. null = mai venduto
   * dal Step 17 (data attivazione storico) o prima dell'esistenza del prodotto.
   */
  lastSoldAt: string | null;
  /** Giorni dall'ultima vendita (rispetto a "oggi"). null se mai venduto. */
  daysSinceLastSale: number | null;
};

/**
 * Prodotti con stock > 0 ma senza ORDER_CONSUMED da almeno N giorni.
 * Default `daysSinceLastSale = 30`.
 *
 * Include sia prodotti "mai venduti" (lastSoldAt = NULL) sia prodotti con
 * ultima vendita più vecchia di N giorni.
 */
export async function getSlowMovers(
  tenantId: string,
  opts: { daysSinceLastSale?: number } = {}
): Promise<SlowMoverRow[]> {
  const days =
    typeof opts.daysSinceLastSale === "number" &&
    Number.isInteger(opts.daysSinceLastSale) &&
    opts.daysSinceLastSale >= 1
      ? opts.daysSinceLastSale
      : 30;

  const cutoffIso = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();

  const sql = `
    WITH product_stock AS (
      SELECT
        p.id              AS productId,
        p.name            AS productName,
        p.volume_label    AS productVolumeLabel,
        p.category        AS productCategory,
        p.default_price_cents AS priceCents,
        COALESCE(SUM(ws.quantity), 0) AS stockTotal
      FROM products p
      LEFT JOIN warehouse_stock ws ON ws.product_id = p.id AND ws.tenant_id = p.tenant_id
      WHERE p.tenant_id = ? AND p.active = 1
      GROUP BY p.id
      HAVING stockTotal > 0
    ),
    product_last_sold AS (
      SELECT product_id, MAX(created_at) AS lastSoldAt
      FROM stock_movements
      WHERE tenant_id = ? AND type = 'ORDER_CONSUMED'
      GROUP BY product_id
    )
    SELECT
      ps.productId,
      ps.productName,
      ps.productVolumeLabel,
      ps.productCategory,
      ps.stockTotal,
      ps.stockTotal * COALESCE(ps.priceCents, 0) AS stockValueCents,
      pls.lastSoldAt AS lastSoldAt
    FROM product_stock ps
    LEFT JOIN product_last_sold pls ON pls.product_id = ps.productId
    WHERE pls.lastSoldAt IS NULL OR pls.lastSoldAt < ?
    ORDER BY (pls.lastSoldAt IS NULL) DESC,
             pls.lastSoldAt ASC,
             ps.stockTotal DESC,
             ps.productName ASC
    LIMIT 500
  `;

  const rows = sqliteDb.prepare(sql).all(tenantId, tenantId, cutoffIso) as Array<{
    productId: string;
    productName: string;
    productVolumeLabel: string | null;
    productCategory: string;
    stockTotal: number;
    stockValueCents: number;
    lastSoldAt: string | null;
  }>;

  const now = Date.now();
  return rows.map((r) => {
    let daysSince: number | null = null;
    if (r.lastSoldAt) {
      const ms = now - new Date(r.lastSoldAt).getTime();
      daysSince = Math.floor(ms / (24 * 3600 * 1000));
    }
    return {
      productId: r.productId,
      productName: r.productName,
      productVolumeLabel: r.productVolumeLabel,
      productCategory: r.productCategory,
      stockTotal: Number(r.stockTotal) || 0,
      stockValueCents: Number(r.stockValueCents) || 0,
      lastSoldAt: r.lastSoldAt,
      daysSinceLastSale: daysSince,
    };
  });
}

// =====================================================================
// 3. INVENTORY VALUE
// =====================================================================

export type InventoryValueByZone = {
  zoneId: string;
  zoneName: string;
  zoneIsMain: boolean;
  /** Numero di prodotti distinti con stock > 0 nella zona. */
  distinctProducts: number;
  /** Pezzi totali nella zona (somma quantity). */
  totalQuantity: number;
  /** Valore in centesimi: SUM(quantity * default_price_cents). */
  valueCents: number;
};

export type InventoryValueReport = {
  /** Totale tenant. */
  totalValueCents: number;
  totalQuantity: number;
  distinctProducts: number;
  /** Breakdown per zona, ordinato per valore DESC. */
  byZone: InventoryValueByZone[];
};

/**
 * Calcola il valore della giacenza (a listino corrente) per ogni zona del tenant
 * + totale tenant. Esclude prodotti archiviati.
 */
export async function getInventoryValue(tenantId: string): Promise<InventoryValueReport> {
  const sql = `
    SELECT
      ws.zone_id              AS zoneId,
      wz.name                 AS zoneName,
      wz.is_main_warehouse    AS zoneIsMain,
      COUNT(DISTINCT ws.product_id) AS distinctProducts,
      SUM(ws.quantity)        AS totalQuantity,
      SUM(ws.quantity * COALESCE(p.default_price_cents, 0)) AS valueCents
    FROM warehouse_stock ws
    INNER JOIN warehouse_zones wz ON wz.id = ws.zone_id
    INNER JOIN products p         ON p.id = ws.product_id
    WHERE ws.tenant_id = ?
      AND p.active = 1
      AND ws.quantity > 0
    GROUP BY ws.zone_id, wz.name, wz.is_main_warehouse
    ORDER BY valueCents DESC
  `;

  const rows = sqliteDb.prepare(sql).all(tenantId) as Array<{
    zoneId: string;
    zoneName: string;
    zoneIsMain: number;
    distinctProducts: number;
    totalQuantity: number;
    valueCents: number;
  }>;

  const byZone: InventoryValueByZone[] = rows.map((r) => ({
    zoneId: r.zoneId,
    zoneName: r.zoneName,
    zoneIsMain: r.zoneIsMain === 1,
    distinctProducts: Number(r.distinctProducts) || 0,
    totalQuantity: Number(r.totalQuantity) || 0,
    valueCents: Number(r.valueCents) || 0,
  }));

  // Totale tenant (somma sui breakdown + count distinto prodotti via query separata
  // perché un prodotto in 2 zone non si conta 2 volte).
  const totalRow = sqliteDb
    .prepare(
      `SELECT
         COUNT(DISTINCT ws.product_id) AS distinctProducts,
         SUM(ws.quantity) AS totalQuantity,
         SUM(ws.quantity * COALESCE(p.default_price_cents, 0)) AS valueCents
       FROM warehouse_stock ws
       INNER JOIN products p ON p.id = ws.product_id
       WHERE ws.tenant_id = ? AND p.active = 1 AND ws.quantity > 0`
    )
    .get(tenantId) as {
      distinctProducts: number;
      totalQuantity: number;
      valueCents: number;
    } | undefined;

  return {
    totalValueCents: totalRow ? Number(totalRow.valueCents) || 0 : 0,
    totalQuantity: totalRow ? Number(totalRow.totalQuantity) || 0 : 0,
    distinctProducts: totalRow ? Number(totalRow.distinctProducts) || 0 : 0,
    byZone,
  };
}
