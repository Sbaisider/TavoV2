import "server-only";
/**
 * Inventario conta rapida (TS-2.4 punto 3): il barman conta gli scaffali di
 * una zona, il sistema calcola gli scostamenti e li applica in UNA transazione
 * come rettifiche (movimenti ADJUSTMENT, reason INVENTARIO). Obiettivo del
 * pilota: inventario completo in 15 minuti, da PC o telefono.
 */
import { randomUUID } from "crypto";
import { sqliteDb } from "@/db";
import * as warehouseZonesRepo from "@/repos/warehouse-zones.repo";
import * as warehouseStockRepo from "@/repos/warehouse-stock.repo";
import * as stockMovementsRepo from "@/repos/stock-movements.repo";
import type { StockWithProduct } from "@/repos/warehouse-stock.repo";
import { getRequestContext } from "@/modules/core/tenancy/request-context";
import { recordPlatformEvent } from "@/repos/auditLog.repo";

export const INVENTORY_COUNT_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  ZONE_NOT_FOUND: "ZONE_NOT_FOUND",
  PRODUCT_NOT_FOUND: "PRODUCT_NOT_FOUND",
  RESERVED_CONFLICT: "RESERVED_CONFLICT",
} as const;

export type InventoryCountErrorCode =
  (typeof INVENTORY_COUNT_ERROR_CODES)[keyof typeof INVENTORY_COUNT_ERROR_CODES];

export function getHttpStatusForInventoryCountErrorCode(code: InventoryCountErrorCode): number {
  switch (code) {
    case INVENTORY_COUNT_ERROR_CODES.BAD_REQUEST:
      return 400;
    case INVENTORY_COUNT_ERROR_CODES.ZONE_NOT_FOUND:
    case INVENTORY_COUNT_ERROR_CODES.PRODUCT_NOT_FOUND:
      return 404;
    case INVENTORY_COUNT_ERROR_CODES.RESERVED_CONFLICT:
      return 409;
    default:
      return 500;
  }
}

type Failure = {
  ok: false;
  code: InventoryCountErrorCode;
  message: string;
  /** Righe che impedirebbero la conferma (pezzi impegnati da ordini in corso). */
  conflicts?: Array<{ productId: string; countedQty: number; reserved: number }>;
};

const COUNTS_MAX = 500;
const QTY_MAX = 1_000_000;

export type CountSheetRow = {
  productId: string;
  productName: string;
  volumeLabel: string | null;
  category: string | null;
  packSize: number | null;
  imageUrl: string | null;
  /** Giacenza registrata ora (il "atteso" del riepilogo differenze). */
  expectedQty: number;
  /** Pezzi impegnati da ordini in corso: la conta non può scendere sotto. */
  reservedQty: number;
};

/** Foglio di conta della zona: una riga per prodotto presente nella zona. */
export async function getCountSheet(
  tenantId: string,
  zoneId: string
): Promise<{ ok: true; data: { zoneName: string; isMainWarehouse: boolean; rows: CountSheetRow[] } } | Failure> {
  const zone = await warehouseZonesRepo.getByIdAndTenant(zoneId, tenantId);
  if (!zone) {
    return { ok: false, code: INVENTORY_COUNT_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
  }
  const stock: StockWithProduct[] = await warehouseStockRepo.listByZoneId(zoneId);
  const rows: CountSheetRow[] = stock
    .filter((s) => s.productActive)
    .map((s) => ({
      productId: s.productId,
      productName: s.productName,
      volumeLabel: s.productVolumeLabel,
      category: s.productCategory,
      packSize: s.productPackSize,
      imageUrl: s.productImageUrl,
      expectedQty: s.quantity,
      reservedQty: s.qtyReserved,
    }))
    .sort((a, b) => a.productName.localeCompare(b.productName, "it"));
  return { ok: true, data: { zoneName: zone.name, isMainWarehouse: zone.isMainWarehouse, rows } };
}

export type CountEntry = { productId: string; countedQty: number };

export type AppliedAdjustment = {
  productId: string;
  delta: number;
  movementId: string;
};

/**
 * Applica la conta: per ogni prodotto, delta = contato − registrato; i delta
 * ≠ 0 diventano rettifiche ADJUSTMENT (reason INVENTARIO) in un'unica
 * transazione, tutte o nessuna. Un prodotto contato sotto i pezzi impegnati
 * dagli ordini in corso blocca la conferma (RESERVED_CONFLICT con l'elenco).
 */
export async function applyInventoryCount(
  tenantId: string,
  args: { zoneId: string; counts: CountEntry[]; note?: string | null; actorUserId: string }
): Promise<
  | {
      ok: true;
      data: { applied: AppliedAdjustment[]; unchanged: number; zoneId: string };
    }
  | Failure
> {
  const zone = await warehouseZonesRepo.getByIdAndTenant(args.zoneId, tenantId);
  if (!zone) {
    return { ok: false, code: INVENTORY_COUNT_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
  }
  if (!Array.isArray(args.counts) || args.counts.length === 0 || args.counts.length > COUNTS_MAX) {
    return {
      ok: false,
      code: INVENTORY_COUNT_ERROR_CODES.BAD_REQUEST,
      message: `Servono da 1 a ${COUNTS_MAX} righe di conta`,
    };
  }
  const seen = new Set<string>();
  for (const c of args.counts) {
    if (!c || typeof c.productId !== "string" || c.productId.length === 0) {
      return { ok: false, code: INVENTORY_COUNT_ERROR_CODES.BAD_REQUEST, message: "productId mancante" };
    }
    if (seen.has(c.productId)) {
      return {
        ok: false,
        code: INVENTORY_COUNT_ERROR_CODES.BAD_REQUEST,
        message: "Prodotto ripetuto nella conta",
      };
    }
    seen.add(c.productId);
    if (!Number.isInteger(c.countedQty) || c.countedQty < 0 || c.countedQty > QTY_MAX) {
      return {
        ok: false,
        code: INVENTORY_COUNT_ERROR_CODES.BAD_REQUEST,
        message: `countedQty deve essere un intero tra 0 e ${QTY_MAX}`,
      };
    }
  }
  const note = typeof args.note === "string" ? args.note.slice(0, 1000) : null;

  // Prodotti del tenant (validazione) + stock attuale della zona.
  const productIds = args.counts.map((c) => c.productId);
  const placeholders = productIds.map(() => "?").join(",");
  const productRows = sqliteDb
    .prepare(`SELECT id FROM products WHERE tenant_id = ? AND id IN (${placeholders})`)
    .all(tenantId, ...productIds) as Array<{ id: string }>;
  if (productRows.length !== productIds.length) {
    return {
      ok: false,
      code: INVENTORY_COUNT_ERROR_CODES.PRODUCT_NOT_FOUND,
      message: "Uno o più prodotti non esistono nel catalogo",
    };
  }

  const now = new Date().toISOString();
  const ctxUserId = getRequestContext()?.userId ?? args.actorUserId;
  const applied: AppliedAdjustment[] = [];
  let unchanged = 0;
  const conflicts: Array<{ productId: string; countedQty: number; reserved: number }> = [];

  try {
    const runTx = sqliteDb.transaction(() => {
      for (const count of args.counts) {
        const existing = sqliteDb
          .prepare(
            `SELECT id, quantity, qty_reserved FROM warehouse_stock WHERE zone_id = ? AND product_id = ?`
          )
          .get(args.zoneId, count.productId) as
          | { id: string; quantity: number; qty_reserved: number }
          | undefined;

        const current = existing?.quantity ?? 0;
        const reserved = existing?.qty_reserved ?? 0;
        const delta = count.countedQty - current;

        if (delta === 0) {
          unchanged += 1;
          continue;
        }
        // qty_reserved ≤ quantity è un CHECK del DB: contare sotto l'impegnato
        // significa che c'è un ordine in corso su pezzi che non esistono più.
        if (count.countedQty < reserved) {
          conflicts.push({ productId: count.productId, countedQty: count.countedQty, reserved });
          continue;
        }

        if (existing) {
          sqliteDb
            .prepare(`UPDATE warehouse_stock SET quantity = ?, updated_at = ? WHERE id = ?`)
            .run(count.countedQty, now, existing.id);
        } else {
          sqliteDb
            .prepare(
              `INSERT INTO warehouse_stock (id, tenant_id, zone_id, product_id, quantity, qty_reserved, default_quantity, updated_at)
               VALUES (?, ?, ?, ?, ?, 0, NULL, ?)`
            )
            .run(randomUUID(), tenantId, args.zoneId, count.productId, count.countedQty, now);
        }

        const inserted = stockMovementsRepo.insertSync({
          tenantId,
          type: "ADJUSTMENT",
          productId: count.productId,
          fromZoneId: delta < 0 ? args.zoneId : null,
          toZoneId: delta > 0 ? args.zoneId : null,
          quantity: Math.abs(delta),
          reason: "INVENTARIO",
          note: note ?? "Inventario conta rapida",
          sourceType: null,
          sourceId: null,
          actorUserId: args.actorUserId,
          createdAt: now,
        });
        applied.push({ productId: count.productId, delta, movementId: inserted.id });
      }

      // Tutte o nessuna: un conflitto sugli impegnati annulla l'intera conta.
      if (conflicts.length > 0) {
        throw new Error("__RESERVED_CONFLICT__");
      }
    });
    runTx();
  } catch (err) {
    if (err instanceof Error && err.message === "__RESERVED_CONFLICT__") {
      return {
        ok: false,
        code: INVENTORY_COUNT_ERROR_CODES.RESERVED_CONFLICT,
        message:
          "Alcuni prodotti sono contati sotto i pezzi impegnati da ordini in corso: chiudi o annulla prima quegli ordini",
        conflicts,
      };
    }
    throw err;
  }

  void recordPlatformEvent({
    tenantId,
    actorUserId: args.actorUserId,
    action: "inventory.count_applied",
    entityType: "warehouse_zone",
    entityId: args.zoneId,
    meta: {
      counted: args.counts.length,
      adjustments: applied.length,
      unchanged,
    },
  });

  return { ok: true, data: { applied, unchanged, zoneId: args.zoneId } };
}
