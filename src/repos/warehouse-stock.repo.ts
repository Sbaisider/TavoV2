import "server-only";
import { db, sqliteDb } from "@/db";
import { warehouseStock, warehouseZones, products } from "@/db/schema";
import { eq, and, asc, sql } from "drizzle-orm";
import type { WarehouseStock, Product } from "@/db/schema";

/** Riga stock arricchita coi campi del prodotto (per la UI "dettaglio zona"). */
export type StockWithProduct = WarehouseStock & {
  productName: string;
  productCategory: string;
  productImageUrl: string | null;
  productVolumeLabel: string | null;
  productActive: boolean;
  /** Snapshot prezzo unitario in centesimi: usato dal composer ordini per congelare unit_price_cents_snapshot all'INSERT riga. */
  productDefaultPriceCents: number;
  /** Flag visibilità menù (Ondata 2B). Il composer ordini filtra menuVisible=true. */
  productMenuVisible: boolean;
  /** Pezzi per cartone (TS-2.4: arrotondamento delta distinte, riepilogo conta). */
  productPackSize: number | null;
};

/**
 * Lista lo stock di una zona, joinato con i campi prodotto per la UI dettaglio.
 * Ordinato per sort_order ASC del prodotto, poi name ASC.
 */
export async function listByZoneId(zoneId: string): Promise<StockWithProduct[]> {
  return db
    .select({
      id: warehouseStock.id,
      tenantId: warehouseStock.tenantId,
      zoneId: warehouseStock.zoneId,
      productId: warehouseStock.productId,
      quantity: warehouseStock.quantity,
      qtyReserved: warehouseStock.qtyReserved,
      defaultQuantity: warehouseStock.defaultQuantity,
      lowThreshold: warehouseStock.lowThreshold,
      updatedAt: warehouseStock.updatedAt,
      productName: products.name,
      productCategory: products.category,
      productImageUrl: products.imageUrl,
      productVolumeLabel: products.volumeLabel,
      productActive: products.active,
      productDefaultPriceCents: products.defaultPriceCents,
      productMenuVisible: products.menuVisible,
      productPackSize: products.packSize,
    })
    .from(warehouseStock)
    .innerJoin(products, eq(warehouseStock.productId, products.id))
    .where(eq(warehouseStock.zoneId, zoneId))
    .orderBy(asc(products.sortOrder), asc(products.name));
}

export async function getByZoneAndProduct(
  zoneId: string,
  productId: string
): Promise<WarehouseStock | null> {
  const row = await db.query.warehouseStock.findFirst({
    where: and(eq(warehouseStock.zoneId, zoneId), eq(warehouseStock.productId, productId)),
  });
  return row ?? null;
}

/** Aggiorna SOLO `defaultQuantity` di una riga stock esistente. */
export async function updateDefaultQuantity(
  zoneId: string,
  productId: string,
  defaultQuantity: number | null,
  updatedAt: string
): Promise<void> {
  await db
    .update(warehouseStock)
    .set({ defaultQuantity, updatedAt })
    .where(and(eq(warehouseStock.zoneId, zoneId), eq(warehouseStock.productId, productId)));
}

/** Aggiorna SOLO `lowThreshold` (Step 18). null = rimuove la soglia (no alert). */
export async function updateLowThreshold(
  zoneId: string,
  productId: string,
  lowThreshold: number | null,
  updatedAt: string
): Promise<void> {
  await db
    .update(warehouseStock)
    .set({ lowThreshold, updatedAt })
    .where(and(eq(warehouseStock.zoneId, zoneId), eq(warehouseStock.productId, productId)));
}

/**
 * Trasferimento atomico di stock tra due zone (es. dal magazzino centrale a una zona fisica).
 * Decrementa `quantity` sulla zona origine, incrementa (o crea) la riga sulla destinazione.
 * Restituisce { ok: true } o { ok: false, code, message } in caso di errore.
 *
 * CHECK CONSTRAINT GARANTITO: quantity ≥ 0 e qty_reserved ≤ quantity sono enforced a livello DB.
 * Se la disponibilità (quantity - qty_reserved) sulla zona origine è < N, il transfer fallisce.
 */
export async function transferStock(args: {
  tenantId: string;
  fromZoneId: string;
  toZoneId: string;
  productId: string;
  quantity: number;
  updatedAt: string;
  /**
   * Callback eseguito DENTRO la stessa transazione, dopo i 2 UPDATE.
   * Usato per registrare il movimento in stock_movements atomicamente.
   * Se lancia, la transazione viene rollbackata.
   */
  extraInTx?: () => void;
}): Promise<
  | { ok: true }
  | { ok: false; code: "ORIGIN_NOT_FOUND" | "INSUFFICIENT_STOCK"; message: string; available?: number }
> {
  // Pre-controllo fuori transazione: legge il fromRow.
  // L'aggiornamento avviene in transazione SYNC (better-sqlite3).
  const fromRow = sqliteDb
    .prepare(`SELECT id, quantity, qty_reserved FROM warehouse_stock WHERE zone_id = ? AND product_id = ?`)
    .get(args.fromZoneId, args.productId) as
    | { id: string; quantity: number; qty_reserved: number }
    | undefined;

  if (!fromRow) {
    return {
      ok: false as const,
      code: "ORIGIN_NOT_FOUND" as const,
      message: "Il prodotto non è presente nella zona di origine",
    };
  }
  const available = fromRow.quantity - fromRow.qty_reserved;
  if (available < args.quantity) {
    return {
      ok: false as const,
      code: "INSUFFICIENT_STOCK" as const,
      message: `Stock insufficiente in origine: disponibili ${available}, richiesti ${args.quantity}`,
      available,
    };
  }

  const runTx = sqliteDb.transaction(() => {
    // Decrementa origine
    sqliteDb
      .prepare(`UPDATE warehouse_stock SET quantity = ?, updated_at = ? WHERE id = ?`)
      .run(fromRow.quantity - args.quantity, args.updatedAt, fromRow.id);

    // Incrementa destinazione (upsert)
    const toRow = sqliteDb
      .prepare(`SELECT id, quantity FROM warehouse_stock WHERE zone_id = ? AND product_id = ?`)
      .get(args.toZoneId, args.productId) as { id: string; quantity: number } | undefined;

    if (toRow) {
      sqliteDb
        .prepare(`UPDATE warehouse_stock SET quantity = ?, updated_at = ? WHERE id = ?`)
        .run(toRow.quantity + args.quantity, args.updatedAt, toRow.id);
    } else {
      sqliteDb
        .prepare(
          `INSERT INTO warehouse_stock (id, tenant_id, zone_id, product_id, quantity, qty_reserved, default_quantity, updated_at)
           VALUES (?, ?, ?, ?, ?, 0, NULL, ?)`
        )
        .run(crypto.randomUUID(), args.tenantId, args.toZoneId, args.productId, args.quantity, args.updatedAt);
    }

    // Estensione transazione: registra il movimento (o qualsiasi altra operazione
    // che deve essere atomica con i 2 UPDATE sopra).
    if (args.extraInTx) args.extraInTx();
  });

  runTx();
  return { ok: true as const };
}

/**
 * Incrementa lo stock di una zona di N unità per un prodotto (upsert).
 * Nota: il logging del movimento LOAD è gestito direttamente in stock-loads.service.ts.
 */
export async function addStockToZone(args: {
  tenantId: string;
  zoneId: string;
  productId: string;
  quantity: number;
  updatedAt: string;
}): Promise<void> {
  const runTx = sqliteDb.transaction(() => {
    const existing = sqliteDb
      .prepare(`SELECT id, quantity FROM warehouse_stock WHERE zone_id = ? AND product_id = ?`)
      .get(args.zoneId, args.productId) as { id: string; quantity: number } | undefined;

    if (existing) {
      sqliteDb
        .prepare(`UPDATE warehouse_stock SET quantity = ?, updated_at = ? WHERE id = ?`)
        .run(existing.quantity + args.quantity, args.updatedAt, existing.id);
    } else {
      sqliteDb
        .prepare(
          `INSERT INTO warehouse_stock (id, tenant_id, zone_id, product_id, quantity, qty_reserved, default_quantity, updated_at)
           VALUES (?, ?, ?, ?, ?, 0, NULL, ?)`
        )
        .run(crypto.randomUUID(), args.tenantId, args.zoneId, args.productId, args.quantity, args.updatedAt);
    }
  });

  runTx();
}

/** Conta le righe stock di una zona. Utile per check pre-eliminazione zona. */
export async function countByZoneId(zoneId: string): Promise<number> {
  const rows = await db
    .select({ id: warehouseStock.id })
    .from(warehouseStock)
    .where(eq(warehouseStock.zoneId, zoneId));
  return rows.length;
}

/**
 * Aggrega le quantità totali per ogni prodotto del tenant (somma su tutte le zone, incluso
 * il magazzino centrale). Ritorna una Map per lookup veloce in UI catalogo.
 * NB: somma `quantity`, non sottrae `qty_reserved` (è lo stock fisico complessivo).
 */
export async function getTotalQuantitiesByTenant(tenantId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({
      productId: warehouseStock.productId,
      total: sql<number>`SUM(${warehouseStock.quantity})`,
    })
    .from(warehouseStock)
    .where(eq(warehouseStock.tenantId, tenantId))
    .groupBy(warehouseStock.productId);
  const map = new Map<string, number>();
  for (const r of rows) {
    map.set(r.productId, Number(r.total) || 0);
  }
  return map;
}

/**
 * Aggrega le quantità per (prodotto, zona) per tutto il tenant. Ritorna una Map
 * da productId → array di righe { zoneId, zoneName, isMainWarehouse, quantity }.
 *
 * Usato dalla pagina Catalogo per mostrare il breakdown per zona nella colonna
 * "Quantità" (Magazzino centrale + altre zone).
 *
 * Ordine all'interno di ogni array: magazzino centrale per primo, poi le altre
 * zone ordinate per sortOrder e nome.
 */
export async function getQuantitiesByProductByZone(
  tenantId: string
): Promise<
  Map<string, Array<{ zoneId: string; zoneName: string; isMainWarehouse: boolean; quantity: number }>>
> {
  const rows = await db
    .select({
      productId: warehouseStock.productId,
      zoneId: warehouseStock.zoneId,
      zoneName: warehouseZones.name,
      isMainWarehouse: warehouseZones.isMainWarehouse,
      quantity: warehouseStock.quantity,
      sortOrder: warehouseZones.sortOrder,
    })
    .from(warehouseStock)
    .innerJoin(warehouseZones, eq(warehouseStock.zoneId, warehouseZones.id))
    .where(eq(warehouseStock.tenantId, tenantId))
    .orderBy(
      // Magazzino centrale primo (is_main_warehouse desc), poi sortOrder, poi nome
      sql`${warehouseZones.isMainWarehouse} DESC`,
      asc(warehouseZones.sortOrder),
      asc(warehouseZones.name)
    );

  const map = new Map<
    string,
    Array<{ zoneId: string; zoneName: string; isMainWarehouse: boolean; quantity: number }>
  >();
  for (const r of rows) {
    const list = map.get(r.productId) ?? [];
    list.push({
      zoneId: r.zoneId,
      zoneName: r.zoneName,
      isMainWarehouse: Boolean(r.isMainWarehouse),
      quantity: Number(r.quantity) || 0,
    });
    map.set(r.productId, list);
  }
  return map;
}

/**
 * Step 18 — Alert soglia bassa.
 * Riga restituita dalla lista alert: stock + dati di contesto per la UI.
 */
export type StockAlertRow = {
  zoneId: string;
  zoneName: string;
  zoneIsMain: boolean;
  productId: string;
  productName: string;
  productVolumeLabel: string | null;
  productImageUrl: string | null;
  quantity: number;
  qtyReserved: number;
  available: number;
  lowThreshold: number;
  /** Percentuale "sotto soglia": 0 = esattamente soglia, 100 = stock a zero. Usato per ordinare per gravità. */
  severityPct: number;
};

/**
 * Lista alert del tenant: tutte le righe di warehouse_stock dove
 *   low_threshold IS NOT NULL AND (quantity - qty_reserved) < low_threshold
 * Ordinate per gravità DESC (più gravi prime).
 */
export async function listAlerts(tenantId: string): Promise<StockAlertRow[]> {
  const rows = sqliteDb
    .prepare(
      `SELECT
         ws.zone_id                AS zoneId,
         wz.name                   AS zoneName,
         wz.is_main_warehouse      AS zoneIsMain,
         ws.product_id             AS productId,
         p.name                    AS productName,
         p.volume_label            AS productVolumeLabel,
         p.image_url               AS productImageUrl,
         ws.quantity               AS quantity,
         ws.qty_reserved           AS qtyReserved,
         (ws.quantity - ws.qty_reserved) AS available,
         ws.low_threshold          AS lowThreshold
       FROM warehouse_stock ws
       INNER JOIN warehouse_zones wz ON wz.id = ws.zone_id
       INNER JOIN products p         ON p.id = ws.product_id
       WHERE ws.tenant_id = ?
         AND ws.low_threshold IS NOT NULL
         AND (ws.quantity - ws.qty_reserved) < ws.low_threshold
         AND p.active = 1
       ORDER BY
         CASE WHEN ws.low_threshold = 0 THEN 0
              ELSE 1.0 * (ws.low_threshold - (ws.quantity - ws.qty_reserved)) / ws.low_threshold
         END DESC,
         p.name ASC`
    )
    .all(tenantId) as Array<{
      zoneId: string; zoneName: string; zoneIsMain: number;
      productId: string; productName: string; productVolumeLabel: string | null;
      productImageUrl: string | null; quantity: number; qtyReserved: number;
      available: number; lowThreshold: number;
    }>;

  return rows.map((r) => {
    let severityPct = 0;
    if (r.lowThreshold === 0) {
      severityPct = r.available <= 0 ? 100 : 0;
    } else {
      severityPct = Math.max(
        0,
        Math.min(100, Math.round(((r.lowThreshold - r.available) / r.lowThreshold) * 100))
      );
    }
    return {
      zoneId: r.zoneId,
      zoneName: r.zoneName,
      zoneIsMain: r.zoneIsMain === 1,
      productId: r.productId,
      productName: r.productName,
      productVolumeLabel: r.productVolumeLabel,
      productImageUrl: r.productImageUrl,
      quantity: r.quantity,
      qtyReserved: r.qtyReserved,
      available: r.available,
      lowThreshold: r.lowThreshold,
      severityPct,
    };
  });
}

/** Conta gli alert attivi del tenant. Usato per badge contatore in UI. */
export async function countAlerts(tenantId: string): Promise<number> {
  const row = sqliteDb
    .prepare(
      `SELECT COUNT(*) as c
       FROM warehouse_stock ws
       INNER JOIN products p ON p.id = ws.product_id
       WHERE ws.tenant_id = ?
         AND ws.low_threshold IS NOT NULL
         AND (ws.quantity - ws.qty_reserved) < ws.low_threshold
         AND p.active = 1`
    )
    .get(tenantId) as { c: number } | undefined;
  return row?.c ?? 0;
}

/** Per evitare re-import: ri-esporta il tipo Product per chi lo importa via questo modulo. */
export type { Product };
