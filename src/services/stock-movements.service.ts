import "server-only";
import { sqliteDb } from "@/db";
import * as stockMovementsRepo from "@/repos/stock-movements.repo";
import * as warehouseZonesRepo from "@/repos/warehouse-zones.repo";
import * as productsRepo from "@/repos/products.repo";
import type {
  ListMovementsFilters,
  MovementListRow,
} from "@/repos/stock-movements.repo";
import type { StockMovementType, StockMovementReason } from "@/db/schema";

// --- Error codes ---
export const STOCK_MOVEMENTS_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  ZONE_NOT_FOUND: "ZONE_NOT_FOUND",
  PRODUCT_NOT_FOUND: "PRODUCT_NOT_FOUND",
  PRODUCT_ARCHIVED: "PRODUCT_ARCHIVED",
  STOCK_NOT_FOUND: "STOCK_NOT_FOUND",
  INSUFFICIENT_AVAILABLE: "INSUFFICIENT_AVAILABLE",
  INVALID_REASON: "INVALID_REASON",
  INVALID_DELTA: "INVALID_DELTA",
} as const;

export type StockMovementsErrorCode =
  (typeof STOCK_MOVEMENTS_ERROR_CODES)[keyof typeof STOCK_MOVEMENTS_ERROR_CODES];

export function getHttpStatusForStockMovementsErrorCode(
  code: StockMovementsErrorCode
): number {
  switch (code) {
    case STOCK_MOVEMENTS_ERROR_CODES.BAD_REQUEST:
    case STOCK_MOVEMENTS_ERROR_CODES.INVALID_REASON:
    case STOCK_MOVEMENTS_ERROR_CODES.INVALID_DELTA:
      return 400;
    case STOCK_MOVEMENTS_ERROR_CODES.ZONE_NOT_FOUND:
    case STOCK_MOVEMENTS_ERROR_CODES.PRODUCT_NOT_FOUND:
    case STOCK_MOVEMENTS_ERROR_CODES.STOCK_NOT_FOUND:
      return 404;
    case STOCK_MOVEMENTS_ERROR_CODES.PRODUCT_ARCHIVED:
    case STOCK_MOVEMENTS_ERROR_CODES.INSUFFICIENT_AVAILABLE:
      return 409;
    default:
      return 500;
  }
}

const VALID_REASONS: readonly StockMovementReason[] = [
  "ROTTURA",
  "INVENTARIO",
  "OMAGGIO",
  "ERRORE_CARICO",
  "ALTRO",
] as const;

const VALID_TYPES: readonly StockMovementType[] = [
  "LOAD",
  "TRANSFER",
  "ORDER_CONSUMED",
  "ADJUSTMENT",
] as const;

const ABS_DELTA_MAX = 1_000_000;
const NOTE_MAX = 1000;

/** Lista movimenti del tenant con filtri opzionali. */
export async function listMovements(
  tenantId: string,
  filters: ListMovementsFilters = {}
): Promise<MovementListRow[]> {
  // Validazione filtri (silenziosa: i filtri invalidi vengono ignorati).
  const sanitized: ListMovementsFilters = {};
  if (typeof filters.productId === "string" && filters.productId.length > 0) {
    sanitized.productId = filters.productId;
  }
  if (typeof filters.zoneId === "string" && filters.zoneId.length > 0) {
    sanitized.zoneId = filters.zoneId;
  }
  if (
    typeof filters.type === "string" &&
    (VALID_TYPES as readonly string[]).includes(filters.type)
  ) {
    sanitized.type = filters.type as StockMovementType;
  }
  if (typeof filters.dateFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateFrom)) {
    sanitized.dateFrom = filters.dateFrom;
  }
  if (typeof filters.dateTo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateTo)) {
    sanitized.dateTo = filters.dateTo;
  }
  return stockMovementsRepo.listByTenantWithFilters(tenantId, sanitized);
}

/**
 * Rettifica manuale dello stock per una coppia (zona, prodotto).
 *
 * Atomico in transazione SYNC:
 *   1. UPDATE warehouse_stock SET quantity = quantity + delta (può essere negativo)
 *   2. INSERT stock_movements con type='ADJUSTMENT'
 *
 * Vincoli:
 *   - delta intero ≠ 0, |delta| ≤ 1_000_000
 *   - reason in lista chiusa (ROTTURA/INVENTARIO/OMAGGIO/ERRORE_CARICO/ALTRO)
 *   - note opzionale, max 1000 char
 *   - zona tenant-scoped → ZONE_NOT_FOUND
 *   - prodotto tenant-scoped + non archiviato → PRODUCT_NOT_FOUND / PRODUCT_ARCHIVED
 *   - se delta < 0: la riga stock deve esistere → STOCK_NOT_FOUND
 *   - se delta < 0: |delta| ≤ available (quantity - qty_reserved) → INSUFFICIENT_AVAILABLE
 *   - se delta > 0 e la riga stock non esiste, la creiamo (UPSERT come addStockToZone).
 *
 * Nota su INSUFFICIENT_AVAILABLE: anche le rettifiche negative non possono "scendere"
 * sotto qty_reserved (i pezzi promessi a ordini INVIATO/LETTO). Se servisse forzare
 * (es. "ho rotto bottiglie che erano già impegnate"), bisognerà prima annullare
 * l'ordine corrispondente.
 */
export async function adjustStock(
  tenantId: string,
  args: {
    zoneId: string;
    productId: string;
    delta: number;
    reason: string;
    note?: string | null;
    actorUserId: string;
  }
): Promise<
  | { ok: true; data: { newQuantity: number; movementId: string } }
  | { ok: false; code: StockMovementsErrorCode; message: string; available?: number }
> {
  // --- Validazione input ---
  if (
    typeof args.delta !== "number" ||
    !Number.isInteger(args.delta) ||
    args.delta === 0
  ) {
    return {
      ok: false,
      code: STOCK_MOVEMENTS_ERROR_CODES.INVALID_DELTA,
      message: "Il delta deve essere un numero intero diverso da zero",
    };
  }
  if (Math.abs(args.delta) > ABS_DELTA_MAX) {
    return {
      ok: false,
      code: STOCK_MOVEMENTS_ERROR_CODES.INVALID_DELTA,
      message: `Delta troppo grande: massimo ±${ABS_DELTA_MAX} pezzi`,
    };
  }

  if (!(VALID_REASONS as readonly string[]).includes(args.reason)) {
    return {
      ok: false,
      code: STOCK_MOVEMENTS_ERROR_CODES.INVALID_REASON,
      message:
        "Motivo non valido. Ammessi: ROTTURA, INVENTARIO, OMAGGIO, ERRORE_CARICO, ALTRO",
    };
  }

  const note = args.note != null ? String(args.note).trim().slice(0, NOTE_MAX) : null;

  // --- Validazione entità ---
  const zone = await warehouseZonesRepo.getByIdAndTenant(args.zoneId, tenantId);
  if (!zone) {
    return {
      ok: false,
      code: STOCK_MOVEMENTS_ERROR_CODES.ZONE_NOT_FOUND,
      message: "Zona non trovata",
    };
  }
  const product = await productsRepo.getByIdAndTenant(args.productId, tenantId);
  if (!product) {
    return {
      ok: false,
      code: STOCK_MOVEMENTS_ERROR_CODES.PRODUCT_NOT_FOUND,
      message: "Prodotto non trovato",
    };
  }
  if (!product.active) {
    return {
      ok: false,
      code: STOCK_MOVEMENTS_ERROR_CODES.PRODUCT_ARCHIVED,
      message: "Il prodotto è archiviato: ripristinalo prima di rettificarne lo stock",
    };
  }

  const absQty = Math.abs(args.delta);
  const now = new Date().toISOString();
  const reasonTyped = args.reason as StockMovementReason;

  // --- Pre-check disponibilità per delta negativo (fuori transazione) ---
  if (args.delta < 0) {
    const stockRow = sqliteDb
      .prepare(
        `SELECT quantity, qty_reserved FROM warehouse_stock WHERE zone_id = ? AND product_id = ?`
      )
      .get(args.zoneId, args.productId) as
      | { quantity: number; qty_reserved: number }
      | undefined;

    if (!stockRow) {
      return {
        ok: false,
        code: STOCK_MOVEMENTS_ERROR_CODES.STOCK_NOT_FOUND,
        message:
          "Il prodotto non è presente in questa zona: non puoi rettificare negativamente",
      };
    }
    const available = stockRow.quantity - stockRow.qty_reserved;
    if (absQty > available) {
      return {
        ok: false,
        code: STOCK_MOVEMENTS_ERROR_CODES.INSUFFICIENT_AVAILABLE,
        message: `Disponibili solo ${available} pezzi: non puoi togliere ${absQty}. Annulla prima eventuali ordini che impegnano i pezzi.`,
        available,
      };
    }
  }

  // --- Transazione SYNC: UPDATE/INSERT stock + INSERT movimento ---
  let movementId = "";
  let newQuantity = 0;

  try {
    const runTx = sqliteDb.transaction(() => {
      const existing = sqliteDb
        .prepare(
          `SELECT id, quantity FROM warehouse_stock WHERE zone_id = ? AND product_id = ?`
        )
        .get(args.zoneId, args.productId) as
        | { id: string; quantity: number }
        | undefined;

      if (existing) {
        const next = existing.quantity + args.delta;
        sqliteDb
          .prepare(
            `UPDATE warehouse_stock SET quantity = ?, updated_at = ? WHERE id = ?`
          )
          .run(next, now, existing.id);
        newQuantity = next;
      } else {
        // delta > 0 (per delta < 0 abbiamo già returnato STOCK_NOT_FOUND sopra)
        sqliteDb
          .prepare(
            `INSERT INTO warehouse_stock (id, tenant_id, zone_id, product_id, quantity, qty_reserved, default_quantity, updated_at)
             VALUES (?, ?, ?, ?, ?, 0, NULL, ?)`
          )
          .run(
            crypto.randomUUID(),
            tenantId,
            args.zoneId,
            args.productId,
            args.delta,
            now
          );
        newQuantity = args.delta;
      }

      // Direzione del movimento:
      //   delta > 0 → entra in zona → toZoneId = zoneId, fromZoneId = null
      //   delta < 0 → esce da zona → fromZoneId = zoneId, toZoneId = null
      const inserted = stockMovementsRepo.insertSync({
        tenantId,
        type: "ADJUSTMENT",
        productId: args.productId,
        fromZoneId: args.delta < 0 ? args.zoneId : null,
        toZoneId: args.delta > 0 ? args.zoneId : null,
        quantity: absQty,
        reason: reasonTyped,
        note,
        sourceType: null,
        sourceId: null,
        actorUserId: args.actorUserId,
        createdAt: now,
      });
      movementId = inserted.id;
    });

    runTx();
  } catch (err) {
    // CHECK constraint (es. quantity < 0 dopo update) → rollback automatico
    const message =
      err instanceof Error ? err.message : "Errore durante la rettifica";
    if (message.toLowerCase().includes("check constraint")) {
      return {
        ok: false,
        code: STOCK_MOVEMENTS_ERROR_CODES.INSUFFICIENT_AVAILABLE,
        message:
          "La rettifica violerebbe i vincoli di magazzino (quantità negativa). Verifica gli ordini in corso.",
      };
    }
    throw err;
  }

  return {
    ok: true,
    data: { newQuantity, movementId },
  };
}
