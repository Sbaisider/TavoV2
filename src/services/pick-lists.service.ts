import "server-only";
/**
 * Distinte di prelievo (TS-2.4 punto 2): «porta 4 Grey Goose al Bar Musa».
 *
 * Generazione: per ogni zona con standard, delta = standard − giacenza fisica
 * della zona; se delta > 0 viene arrotondato per ECCESSO al pack del prodotto.
 * La cambusa (zona sorgente dei tavoli) e il magazzino centrale non sono mai
 * destinatari automatici.
 *
 * Spunta: SOLO alla spunta di una riga si registra il TRANSFER centrale→zona
 * (stessa transazione dell'aggiornamento riga): le giacenze riflettono sempre
 * la realtà fisica, mai il piano. La doppia spunta è idempotente.
 */
import { randomUUID } from "crypto";
import { sqliteDb } from "@/db";
import * as warehouseZonesRepo from "@/repos/warehouse-zones.repo";
import * as warehouseStockRepo from "@/repos/warehouse-stock.repo";
import * as stockMovementsRepo from "@/repos/stock-movements.repo";
import * as standardsRepo from "@/repos/zone-product-standards.repo";
import * as pickListsRepo from "@/repos/pick-lists.repo";
import type { PickListRow, PickListItemRow } from "@/repos/pick-lists.repo";
import type { PickList } from "@/db/schema";
import { getRequestContext } from "@/modules/core/tenancy/request-context";
import { recordPlatformEvent } from "@/repos/auditLog.repo";

export const PICK_LISTS_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  ZONE_NOT_FOUND: "ZONE_NOT_FOUND",
  LIST_NOT_FOUND: "LIST_NOT_FOUND",
  ITEM_NOT_FOUND: "ITEM_NOT_FOUND",
  LIST_NOT_OPEN: "LIST_NOT_OPEN",
  MAIN_WAREHOUSE_NOT_INITIALIZED: "MAIN_WAREHOUSE_NOT_INITIALIZED",
  CAMBUSA_NOT_AUTO_TARGET: "CAMBUSA_NOT_AUTO_TARGET",
  INSUFFICIENT_STOCK: "INSUFFICIENT_STOCK",
  NO_STANDARDS: "NO_STANDARDS",
} as const;

export type PickListsErrorCode =
  (typeof PICK_LISTS_ERROR_CODES)[keyof typeof PICK_LISTS_ERROR_CODES];

export function getHttpStatusForPickListsErrorCode(code: PickListsErrorCode): number {
  switch (code) {
    case PICK_LISTS_ERROR_CODES.BAD_REQUEST:
      return 400;
    case PICK_LISTS_ERROR_CODES.ZONE_NOT_FOUND:
    case PICK_LISTS_ERROR_CODES.LIST_NOT_FOUND:
    case PICK_LISTS_ERROR_CODES.ITEM_NOT_FOUND:
      return 404;
    case PICK_LISTS_ERROR_CODES.LIST_NOT_OPEN:
    case PICK_LISTS_ERROR_CODES.CAMBUSA_NOT_AUTO_TARGET:
    case PICK_LISTS_ERROR_CODES.INSUFFICIENT_STOCK:
    case PICK_LISTS_ERROR_CODES.NO_STANDARDS:
      return 409;
    case PICK_LISTS_ERROR_CODES.MAIN_WAREHOUSE_NOT_INITIALIZED:
      return 409;
    default:
      return 500;
  }
}

type Failure = {
  ok: false;
  code: PickListsErrorCode;
  message: string;
  available?: number;
};

export type PickListOrigin = PickList["origin"];

/**
 * La cambusa è la zona da cui partono le bottiglie per i tavoli: non è un bar
 * e non riceve rifornimento automatico (scheda TS-2.4). Riconoscimento per
 * nome normalizzato, finché le zone non hanno un tipo semantico (TS-7.1).
 */
export function isCambusaZoneName(name: string): boolean {
  return name.normalize("NFKD").toLowerCase().includes("cambusa");
}

/** Arrotonda il delta per eccesso al pack del prodotto (pack null/0 = pezzi singoli). */
export function roundUpToPack(delta: number, packSize: number | null): number {
  if (delta <= 0) return 0;
  const pack = packSize && packSize > 1 ? packSize : 1;
  return Math.ceil(delta / pack) * pack;
}

export type GeneratedListSummary = {
  zoneId: string;
  zoneName: string;
  created: boolean;
  pickListId?: string;
  itemCount?: number;
  /** Perché non è stata creata (nessun delta positivo, zona esclusa…). */
  skippedReason?: "NO_DELTA" | "CAMBUSA" | "NO_STANDARDS";
};

/**
 * Genera le distinte di prelievo. Senza `zoneId` copre tutte le zone del
 * tenant con almeno uno standard, escludendo cambusa e magazzino centrale.
 * Con `zoneId` genera per quella sola zona (cambusa → errore, mai target).
 * Una nuova generazione per una zona annulla l'eventuale distinta aperta
 * precedente (lo stato vero è quello dell'ultima conta/carico).
 */
export async function generatePickLists(
  tenantId: string,
  args: { zoneId?: string; origin: PickListOrigin; actorUserId: string }
): Promise<{ ok: true; data: { generated: GeneratedListSummary[] } } | Failure> {
  const mainZone = await warehouseZonesRepo.findMainWarehouse(tenantId);
  if (!mainZone) {
    return {
      ok: false,
      code: PICK_LISTS_ERROR_CODES.MAIN_WAREHOUSE_NOT_INITIALIZED,
      message: "Magazzino centrale non inizializzato: carica prima una bolla",
    };
  }

  let zones = await warehouseZonesRepo.listByTenantId(tenantId, { includeMainWarehouse: false });
  if (args.zoneId) {
    const zone = zones.find((z) => z.id === args.zoneId);
    if (!zone) {
      return { ok: false, code: PICK_LISTS_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
    }
    if (isCambusaZoneName(zone.name)) {
      return {
        ok: false,
        code: PICK_LISTS_ERROR_CODES.CAMBUSA_NOT_AUTO_TARGET,
        message:
          "La cambusa è la zona sorgente dei tavoli e non riceve rifornimento automatico: usa un trasferimento manuale",
      };
    }
    zones = [zone];
  }

  const allStandards = await standardsRepo.listByTenant(tenantId);
  const standardsByZone = new Map<string, typeof allStandards>();
  for (const s of allStandards) {
    const list = standardsByZone.get(s.zoneId) ?? [];
    list.push(s);
    standardsByZone.set(s.zoneId, list);
  }

  if (args.zoneId && (standardsByZone.get(args.zoneId)?.length ?? 0) === 0) {
    return {
      ok: false,
      code: PICK_LISTS_ERROR_CODES.NO_STANDARDS,
      message: "La zona non ha standard: impostali in Magazzino → Zone",
    };
  }

  const now = new Date().toISOString();
  const ctxUserId = getRequestContext()?.userId ?? args.actorUserId;
  const generated: GeneratedListSummary[] = [];

  for (const zone of zones) {
    const base: GeneratedListSummary = { zoneId: zone.id, zoneName: zone.name, created: false };

    if (isCambusaZoneName(zone.name)) {
      generated.push({ ...base, skippedReason: "CAMBUSA" });
      continue;
    }
    const zoneStandards = standardsByZone.get(zone.id) ?? [];
    if (zoneStandards.length === 0) {
      generated.push({ ...base, skippedReason: "NO_STANDARDS" });
      continue;
    }

    // Giacenza fisica attuale della zona + pack dei prodotti standard.
    const stockRows = sqliteDb
      .prepare(`SELECT product_id, quantity FROM warehouse_stock WHERE tenant_id = ? AND zone_id = ?`)
      .all(tenantId, zone.id) as Array<{ product_id: string; quantity: number }>;
    const stockByProduct = new Map(stockRows.map((r) => [r.product_id, r.quantity]));

    const productIds = zoneStandards.map((s) => s.productId);
    const placeholders = productIds.map(() => "?").join(",");
    const productRows = sqliteDb
      .prepare(
        `SELECT id, pack_size, active FROM products WHERE tenant_id = ? AND id IN (${placeholders})`
      )
      .all(tenantId, ...productIds) as Array<{
      id: string;
      pack_size: number | null;
      active: 0 | 1;
    }>;
    const productById = new Map(productRows.map((p) => [p.id, p]));

    const itemsToCreate: Array<{ productId: string; requestedQty: number }> = [];
    for (const standard of zoneStandards) {
      const product = productById.get(standard.productId);
      if (!product || product.active !== 1) continue; // prodotti archiviati esclusi
      const current = stockByProduct.get(standard.productId) ?? 0;
      const requested = roundUpToPack(standard.standardQty - current, product.pack_size);
      if (requested > 0) itemsToCreate.push({ productId: standard.productId, requestedQty: requested });
    }

    if (itemsToCreate.length === 0) {
      generated.push({ ...base, skippedReason: "NO_DELTA" });
      continue;
    }

    const pickListId = randomUUID();
    const runTx = sqliteDb.transaction(() => {
      // Le distinte aperte precedenti per la zona vengono annullate: valgono
      // solo i delta dell'ultima generazione.
      sqliteDb
        .prepare(
          `UPDATE pick_lists SET status = 'cancelled', updated_at = ?, updated_by = ?
           WHERE tenant_id = ? AND zone_id = ? AND status = 'open' AND deleted_at IS NULL`
        )
        .run(now, ctxUserId, tenantId, zone.id);

      sqliteDb
        .prepare(
          `INSERT INTO pick_lists (id, tenant_id, zone_id, status, origin, created_at, updated_at, created_by, updated_by)
           VALUES (?, ?, ?, 'open', ?, ?, ?, ?, ?)`
        )
        .run(pickListId, tenantId, zone.id, args.origin, now, now, ctxUserId, ctxUserId);

      const insertItem = sqliteDb.prepare(
        `INSERT INTO pick_list_items (id, tenant_id, pick_list_id, product_id, requested_qty, status, created_at, updated_at, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
      );
      for (const item of itemsToCreate) {
        insertItem.run(
          randomUUID(),
          tenantId,
          pickListId,
          item.productId,
          item.requestedQty,
          now,
          now,
          ctxUserId,
          ctxUserId
        );
      }
    });
    runTx();

    void recordPlatformEvent({
      tenantId,
      actorUserId: args.actorUserId,
      action: "pick_list.generated",
      entityType: "pick_list",
      entityId: pickListId,
      meta: { zoneId: zone.id, origin: args.origin, itemCount: itemsToCreate.length },
    });

    generated.push({ ...base, created: true, pickListId, itemCount: itemsToCreate.length });
  }

  return { ok: true, data: { generated } };
}

/** Distinte del tenant, più recenti prima. */
export async function listPickLists(
  tenantId: string,
  opts: { status?: PickList["status"] } = {}
): Promise<PickListRow[]> {
  return pickListsRepo.listByTenantId(tenantId, opts);
}

/** Dettaglio distinta con righe e nome zona. */
export async function getPickList(
  tenantId: string,
  pickListId: string
): Promise<
  | { ok: true; data: { list: PickList; zoneName: string; items: PickListItemRow[] } }
  | Failure
> {
  const list = await pickListsRepo.getByIdAndTenant(pickListId, tenantId);
  if (!list) {
    return { ok: false, code: PICK_LISTS_ERROR_CODES.LIST_NOT_FOUND, message: "Distinta non trovata" };
  }
  const zone = await warehouseZonesRepo.getByIdAndTenant(list.zoneId, tenantId);
  const items = await pickListsRepo.listItemsByListId(tenantId, pickListId);
  return { ok: true, data: { list, zoneName: zone?.name ?? "?", items } };
}

export type CheckItemResult = {
  itemId: string;
  status: "done" | "skipped";
  transferredQty: number | null;
  movementId: string | null;
  listStatus: PickList["status"];
  /** True se la riga era già spuntata: nessun nuovo movimento registrato. */
  idempotent: boolean;
};

/**
 * Spunta («fatto») o salta una riga della distinta. La spunta trasferisce
 * `quantity` (default: la quantità richiesta) dal magazzino centrale alla
 * zona, registra il movimento TRANSFER e aggiorna la riga nella STESSA
 * transazione. Riga già spuntata/saltata → no-op idempotente.
 */
export async function checkPickListItem(
  tenantId: string,
  args: {
    pickListId: string;
    itemId: string;
    action: "done" | "skip";
    quantity?: number;
    actorUserId: string;
  }
): Promise<{ ok: true; data: CheckItemResult } | Failure> {
  const list = await pickListsRepo.getByIdAndTenant(args.pickListId, tenantId);
  if (!list) {
    return { ok: false, code: PICK_LISTS_ERROR_CODES.LIST_NOT_FOUND, message: "Distinta non trovata" };
  }

  const item = sqliteDb
    .prepare(
      `SELECT id, product_id, requested_qty, status, transferred_qty, movement_id
       FROM pick_list_items
       WHERE id = ? AND pick_list_id = ? AND tenant_id = ? AND deleted_at IS NULL`
    )
    .get(args.itemId, args.pickListId, tenantId) as
    | {
        id: string;
        product_id: string;
        requested_qty: number;
        status: "pending" | "done" | "skipped";
        transferred_qty: number | null;
        movement_id: string | null;
      }
    | undefined;
  if (!item) {
    return { ok: false, code: PICK_LISTS_ERROR_CODES.ITEM_NOT_FOUND, message: "Riga non trovata" };
  }

  // Idempotenza: riga già lavorata → si restituisce l'esito registrato.
  if (item.status !== "pending") {
    return {
      ok: true,
      data: {
        itemId: item.id,
        status: item.status,
        transferredQty: item.transferred_qty,
        movementId: item.movement_id,
        listStatus: list.status,
        idempotent: true,
      },
    };
  }

  if (list.status !== "open") {
    return {
      ok: false,
      code: PICK_LISTS_ERROR_CODES.LIST_NOT_OPEN,
      message: "La distinta non è più aperta",
    };
  }

  const now = new Date().toISOString();
  const ctxUserId = getRequestContext()?.userId ?? args.actorUserId;

  const finalizeListIfCompleteSync = (): PickList["status"] => {
    const pendingRow = sqliteDb
      .prepare(
        `SELECT COUNT(*) AS pending FROM pick_list_items
         WHERE tenant_id = ? AND pick_list_id = ? AND status = 'pending' AND deleted_at IS NULL`
      )
      .get(tenantId, args.pickListId) as { pending: number };
    if (pendingRow.pending === 0) {
      sqliteDb
        .prepare(
          `UPDATE pick_lists SET status = 'completed', completed_at = ?, updated_at = ?, updated_by = ? WHERE id = ?`
        )
        .run(now, now, ctxUserId, args.pickListId);
      return "completed";
    }
    return "open";
  };

  if (args.action === "skip") {
    let listStatus: PickList["status"] = "open";
    const runTx = sqliteDb.transaction(() => {
      sqliteDb
        .prepare(
          `UPDATE pick_list_items SET status = 'skipped', done_at = ?, done_by = ?, updated_at = ?, updated_by = ? WHERE id = ?`
        )
        .run(now, args.actorUserId, now, ctxUserId, item.id);
      listStatus = finalizeListIfCompleteSync();
    });
    runTx();
    return {
      ok: true,
      data: {
        itemId: item.id,
        status: "skipped",
        transferredQty: null,
        movementId: null,
        listStatus,
        idempotent: false,
      },
    };
  }

  // action === "done": trasferimento centrale→zona.
  const quantity = args.quantity ?? item.requested_qty;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000) {
    return {
      ok: false,
      code: PICK_LISTS_ERROR_CODES.BAD_REQUEST,
      message: "quantity deve essere un intero ≥ 1",
    };
  }

  const mainZone = await warehouseZonesRepo.findMainWarehouse(tenantId);
  if (!mainZone) {
    return {
      ok: false,
      code: PICK_LISTS_ERROR_CODES.MAIN_WAREHOUSE_NOT_INITIALIZED,
      message: "Magazzino centrale non inizializzato",
    };
  }

  let movementId = "";
  let listStatus: PickList["status"] = "open";
  const transfer = await warehouseStockRepo.transferStock({
    tenantId,
    fromZoneId: mainZone.id,
    toZoneId: list.zoneId,
    productId: item.product_id,
    quantity,
    updatedAt: now,
    extraInTx: () => {
      const inserted = stockMovementsRepo.insertSync({
        tenantId,
        type: "TRANSFER",
        productId: item.product_id,
        fromZoneId: mainZone.id,
        toZoneId: list.zoneId,
        quantity,
        note: `Distinta di prelievo ${args.pickListId}`,
        sourceType: null,
        sourceId: null,
        actorUserId: args.actorUserId,
        createdAt: now,
      });
      movementId = inserted.id;
      sqliteDb
        .prepare(
          `UPDATE pick_list_items
           SET status = 'done', transferred_qty = ?, movement_id = ?, done_at = ?, done_by = ?, updated_at = ?, updated_by = ?
           WHERE id = ?`
        )
        .run(quantity, movementId, now, args.actorUserId, now, ctxUserId, item.id);
      listStatus = finalizeListIfCompleteSync();
    },
  });

  if (!transfer.ok) {
    if (transfer.code === "ORIGIN_NOT_FOUND" || transfer.code === "INSUFFICIENT_STOCK") {
      return {
        ok: false,
        code: PICK_LISTS_ERROR_CODES.INSUFFICIENT_STOCK,
        message:
          transfer.code === "ORIGIN_NOT_FOUND"
            ? "Il prodotto non è nel magazzino centrale: carica o rettifica prima"
            : transfer.message,
        available: transfer.available,
      };
    }
    return { ok: false, code: PICK_LISTS_ERROR_CODES.BAD_REQUEST, message: transfer.message };
  }

  void recordPlatformEvent({
    tenantId,
    actorUserId: args.actorUserId,
    action: "pick_list_item.done",
    entityType: "pick_list_item",
    entityId: item.id,
    meta: { pickListId: args.pickListId, productId: item.product_id, quantity, movementId },
  });

  return {
    ok: true,
    data: {
      itemId: item.id,
      status: "done",
      transferredQty: quantity,
      movementId,
      listStatus,
      idempotent: false,
    },
  };
}
