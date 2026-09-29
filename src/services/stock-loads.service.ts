import "server-only";
import { randomUUID } from "crypto";
import { sqliteDb } from "@/db";
import * as stockLoadsRepo from "@/repos/stock-loads.repo";
import * as productCategoriesRepo from "@/repos/product-categories.repo";
import * as warehouseService from "@/services/warehouse.service";
import * as stockMovementsRepo from "@/repos/stock-movements.repo";
import type { StockLoad } from "@/db/schema";

/** INSERT su audit_log (sync, dentro transazione). */
function insertAuditSync(row: {
  tenantId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  meta: Record<string, unknown>;
  createdAt: string;
}): void {
  sqliteDb
    .prepare(
      `INSERT INTO audit_log (id, tenant_id, actor_user_id, action, entity_type, entity_id, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      randomUUID(),
      row.tenantId,
      row.actorUserId,
      row.action,
      row.entityType,
      row.entityId,
      JSON.stringify(row.meta),
      row.createdAt
    );
}

// --- Error codes ---
export const STOCK_LOAD_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  NO_LOCATION_AVAILABLE: "NO_LOCATION_AVAILABLE",
  PRODUCT_NOT_FOUND: "PRODUCT_NOT_FOUND",
  PRODUCT_DUPLICATE_NAME: "PRODUCT_DUPLICATE_NAME",
  EMPTY_LOAD: "EMPTY_LOAD",
  LOAD_NOT_FOUND: "LOAD_NOT_FOUND",
  LOAD_NOT_REVERSIBLE: "LOAD_NOT_REVERSIBLE",
  INTERNAL: "INTERNAL",
} as const;

export type StockLoadErrorCode = (typeof STOCK_LOAD_ERROR_CODES)[keyof typeof STOCK_LOAD_ERROR_CODES];

export function getHttpStatusForStockLoadErrorCode(code: StockLoadErrorCode): number {
  switch (code) {
    case STOCK_LOAD_ERROR_CODES.BAD_REQUEST:
    case STOCK_LOAD_ERROR_CODES.EMPTY_LOAD:
      return 400;
    case STOCK_LOAD_ERROR_CODES.PRODUCT_NOT_FOUND:
    case STOCK_LOAD_ERROR_CODES.LOAD_NOT_FOUND:
      return 404;
    case STOCK_LOAD_ERROR_CODES.NO_LOCATION_AVAILABLE:
    case STOCK_LOAD_ERROR_CODES.PRODUCT_DUPLICATE_NAME:
    case STOCK_LOAD_ERROR_CODES.LOAD_NOT_REVERSIBLE:
      return 409;
    default:
      return 500;
  }
}

// --- Types payload riga carico ---

/**
 * Tracciabilità U.M./pack/prezzo dal carico (migration 0057). Tutti opzionali:
 * `quantity` resta i PEZZI SINGOLI (già moltiplicati × pack dal client). Questi
 * campi descrivono COSA c'era sulla bolla, per storico e audit.
 */
type LoadLineMeta = {
  unitReceived?: string | null;
  /** Quantità in unità-bolla (es. 10 cartoni) prima del × pack. */
  quantityUnits?: number | null;
  /** Pezzi per cartone applicati (snapshot). */
  packSize?: number | null;
  /** Prezzo unitario d'acquisto in centesimi (per unità U.M.). */
  unitPriceCents?: number | null;
};

/** Riga che usa un prodotto esistente in catalogo. */
export type ExistingProductLine = LoadLineMeta & {
  kind: "existing";
  productId: string;
  quantity: number;
};

/** Riga che crea un prodotto nuovo "inline" durante il carico. */
export type NewProductLine = LoadLineMeta & {
  kind: "new";
  newProduct: {
    name: string;
    category: string;
    /** Opzionale: prezzo si imposta dalla pagina Menù futura. Default 0. */
    defaultPriceCents?: number;
    volumeLabel?: string | null;
    /** Pezzi per cartone del prodotto (es. 24). Persistito su products.pack_size. */
    packSize?: number | null;
    description?: string | null;
    notes?: string | null;
  };
  quantity: number;
};

export type CreateLoadPayload = {
  supplierName?: string | null;
  documentRef?: string | null;
  notes?: string | null;
  /** TS-2.2: id della riga ai_requests se il carico nasce dall'OCR (audit G-08). */
  aiRequestId?: string | null;
  lines: Array<ExistingProductLine | NewProductLine>;
};

// --- Helpers di validazione ---

const NAME_MIN = 1;
const NAME_MAX = 120;
const PRICE_MAX = 100_000_00;
const SUPPLIER_MAX = 120;
const DOCREF_MAX = 60;
const NOTES_MAX = 1000;
const VOLUME_LABEL_MAX = 30;
const DESCRIPTION_MAX = 500;
const PRODUCT_NOTES_MAX = 1000;

function trimOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  return t === "" ? null : t;
}

function validateOptionalText(
  value: unknown,
  fieldLabel: string,
  maxLength: number
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, message: `${fieldLabel}: tipo non valido` };
  const t = value.trim();
  if (t.length === 0) return { ok: true, value: null };
  if (t.length > maxLength) return { ok: false, message: `${fieldLabel} non può superare ${maxLength} caratteri` };
  return { ok: true, value: t };
}

// --- Use cases ---

export async function listLoads(tenantId: string): Promise<stockLoadsRepo.LoadListRow[]> {
  return stockLoadsRepo.listByTenantId(tenantId);
}

/**
 * Crea un carico atomicamente:
 * 1. INSERT testata stock_loads
 * 2. Per ogni riga: se "new" → INSERT in products (duplicate check), altrimenti verifica esistenza prodotto
 * 3. INSERT in stock_load_items con snapshot nome
 * 4. UPSERT su warehouse_stock per la zona magazzino centrale (incrementa quantity)
 * 5. Aggiorna totali sulla testata
 *
 * Pre-condizione: il tenant deve avere almeno una sede (per il magazzino centrale).
 */
export async function createLoad(
  tenantId: string,
  userId: string,
  payload: CreateLoadPayload
): Promise<
  | { ok: true; data: StockLoad }
  | { ok: false; code: StockLoadErrorCode; message: string }
> {
  // --- Validazione testata ---
  const supV = validateOptionalText(payload.supplierName, "Il fornitore", SUPPLIER_MAX);
  if (!supV.ok) return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: supV.message };

  const docV = validateOptionalText(payload.documentRef, "Il numero bolla", DOCREF_MAX);
  if (!docV.ok) return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: docV.message };

  const notesV = validateOptionalText(payload.notes, "Le note", NOTES_MAX);
  if (!notesV.ok) return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: notesV.message };

  // TS-2.2: riferimento (opzionale) alla riga ai_requests dell'OCR — UUID, mai testo libero.
  const aiRequestIdValue =
    typeof payload.aiRequestId === "string" && /^[0-9a-f-]{36}$/i.test(payload.aiRequestId.trim())
      ? payload.aiRequestId.trim()
      : null;

  // --- Validazione righe ---
  if (!Array.isArray(payload.lines) || payload.lines.length === 0) {
    return { ok: false, code: STOCK_LOAD_ERROR_CODES.EMPTY_LOAD, message: "Aggiungi almeno una riga al carico" };
  }

  // Categorie nuove (proposte dall'OCR) da creare in automatico prima di inserire i
  // prodotti. Dedupe case-insensitive: chiave lower(name) → name originale.
  const categoriesToCreate = new Map<string, string>();

  // Pre-validazione di ogni riga (struttura + quantità + per riga "new" anche il sub-form)
  for (let i = 0; i < payload.lines.length; i++) {
    const line = payload.lines[i];
    const lineLabel = `Riga ${i + 1}`;
    if (typeof line.quantity !== "number" || !Number.isInteger(line.quantity) || line.quantity < 1) {
      return {
        ok: false,
        code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST,
        message: `${lineLabel}: quantità deve essere un intero ≥ 1`,
      };
    }
    if (line.kind === "existing") {
      if (typeof line.productId !== "string" || line.productId.length === 0) {
        return {
          ok: false,
          code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST,
          message: `${lineLabel}: productId mancante`,
        };
      }
    } else if (line.kind === "new") {
      const np = line.newProduct;
      if (!np || typeof np !== "object") {
        return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: `${lineLabel}: dati nuovo prodotto mancanti` };
      }
      if (typeof np.name !== "string" || np.name.trim().length < NAME_MIN || np.name.trim().length > NAME_MAX) {
        return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: `${lineLabel}: nome prodotto obbligatorio (1-${NAME_MAX} caratteri)` };
      }
      // Validazione categoria contro DB (tabella product_categories del tenant)
      if (typeof np.category !== "string" || np.category.trim().length === 0) {
        return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: `${lineLabel}: categoria obbligatoria` };
      }
      // Categoria: se non esiste nel club la creiamo in automatico (decisione 2026-06-13).
      // L'OCR bolle propone la categoria del prodotto e "la mette da sola" anche su club
      // che non hanno ancora quella voce. L'input lato UI è un dropdown (categorie esistenti
      // + categoria suggerita dall'OCR), quindi non si creano categorie da typo manuali.
      const catName = np.category.trim();
      const catExists = await productCategoriesRepo.findByNameAndTenantId(tenantId, catName);
      if (!catExists) categoriesToCreate.set(catName.toLowerCase(), catName);
      // Prezzo opzionale (default 0): verrà impostato dalla pagina Menù futura.
      if (np.defaultPriceCents !== undefined) {
        if (typeof np.defaultPriceCents !== "number" || !Number.isInteger(np.defaultPriceCents) || np.defaultPriceCents < 0 || np.defaultPriceCents > PRICE_MAX) {
          return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: `${lineLabel}: prezzo non valido` };
        }
      }
      if (np.volumeLabel !== undefined && np.volumeLabel !== null && typeof np.volumeLabel === "string" && np.volumeLabel.trim().length > VOLUME_LABEL_MAX) {
        return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: `${lineLabel}: litraggio troppo lungo` };
      }
      if (np.description !== undefined && np.description !== null && typeof np.description === "string" && np.description.trim().length > DESCRIPTION_MAX) {
        return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: `${lineLabel}: descrizione troppo lunga` };
      }
      if (np.notes !== undefined && np.notes !== null && typeof np.notes === "string" && np.notes.trim().length > PRODUCT_NOTES_MAX) {
        return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: `${lineLabel}: note prodotto troppo lunghe` };
      }
    } else {
      return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: `${lineLabel}: kind non valido` };
    }
  }

  // --- Auto-create categorie nuove proposte dall'OCR (prima dei prodotti) ---
  if (categoriesToCreate.size > 0) {
    const nowCat = new Date().toISOString();
    for (const name of categoriesToCreate.values()) {
      // Doppio check: scarta duplicati case-insensitive aggiunti nello stesso payload.
      const exists = await productCategoriesRepo.findByNameAndTenantId(tenantId, name);
      if (exists) continue;
      await productCategoriesRepo.insertCategory({
        id: crypto.randomUUID(),
        tenantId,
        name,
        sortOrder: 0,
        active: true,
        createdAt: nowCat,
        updatedAt: nowCat,
      });
    }
  }

  // --- Pre-check magazzino centrale (deve esistere — auto-crea se serve) ---
  const mainRes = await warehouseService.ensureMainWarehouse(tenantId);
  if (!mainRes.ok) {
    return {
      ok: false,
      code: STOCK_LOAD_ERROR_CODES.NO_LOCATION_AVAILABLE,
      message: "Il club non ha sedi: crea una sede prima di caricare merce",
    };
  }
  const mainZoneId = mainRes.data.id;

  // --- Esecuzione atomica (better-sqlite3 sync, raw SQL) ---
  const loadId = crypto.randomUUID();
  const now = new Date().toISOString();

  try {
    const runTx = sqliteDb.transaction(() => {
      // 1. INSERT testata (totali a 0, aggiornati a fine)
      sqliteDb
        .prepare(
          `INSERT INTO stock_loads (id, tenant_id, created_by_user_id, supplier_name, document_ref, notes, total_items, total_quantity, ai_request_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
        )
        .run(loadId, tenantId, userId, supV.value, docV.value, notesV.value, aiRequestIdValue, now);

      let totalItems = 0;
      let totalQuantity = 0;

      const findActiveProductDupStmt = sqliteDb.prepare(
        `SELECT id FROM products WHERE tenant_id = ? AND active = 1 AND lower(name) = lower(?) LIMIT 1`
      );
      const insertProductStmt = sqliteDb.prepare(
        `INSERT INTO products (id, tenant_id, name, category, default_price_cents, description, volume_label, pack_size, notes, image_url, active, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, 0, ?, ?)`
      );
      const findProductStmt = sqliteDb.prepare(
        `SELECT id, name FROM products WHERE id = ? AND tenant_id = ?`
      );
      const insertLoadItemStmt = sqliteDb.prepare(
        `INSERT INTO stock_load_items (id, load_id, product_id, product_name_snapshot, quantity, unit_received, quantity_units, pack_size, unit_price_cents, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const findStockRowStmt = sqliteDb.prepare(
        `SELECT id, quantity FROM warehouse_stock WHERE zone_id = ? AND product_id = ?`
      );
      const updateStockRowStmt = sqliteDb.prepare(
        `UPDATE warehouse_stock SET quantity = ?, updated_at = ? WHERE id = ?`
      );
      const insertStockRowStmt = sqliteDb.prepare(
        `INSERT INTO warehouse_stock (id, tenant_id, zone_id, product_id, quantity, qty_reserved, default_quantity, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, NULL, ?)`
      );

      for (const line of payload.lines) {
        let productId: string;
        let productName: string;

        if (line.kind === "new") {
          const np = line.newProduct;
          const trimmedName = np.name.trim();
          const dup = findActiveProductDupStmt.get(tenantId, trimmedName);
          if (dup) {
            throw new Error(
              `__PRODUCT_DUP__:Un prodotto attivo con il nome "${trimmedName}" esiste già nel catalogo`
            );
          }
          productId = crypto.randomUUID();
          productName = trimmedName;
          const newPack =
            typeof np.packSize === "number" && Number.isInteger(np.packSize) && np.packSize > 1
              ? np.packSize
              : null;
          insertProductStmt.run(
            productId,
            tenantId,
            trimmedName,
            np.category,
            np.defaultPriceCents ?? 0,
            trimOrNull(np.description),
            trimOrNull(np.volumeLabel),
            newPack,
            trimOrNull(np.notes),
            now,
            now
          );
        } else {
          const existing = findProductStmt.get(line.productId, tenantId) as
            | { id: string; name: string }
            | undefined;
          if (!existing) {
            throw new Error(`__PRODUCT_NF__:Prodotto non trovato (id: ${line.productId})`);
          }
          productId = existing.id;
          productName = existing.name;
        }

        // Metadati bolla (migration 0057): unit/quantità-unità/pack/prezzo.
        // Sanitizzati e nullable; `quantity` resta i pezzi singoli.
        const intOrNull = (v: unknown): number | null =>
          typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
        const unitReceived =
          typeof line.unitReceived === "string" && line.unitReceived.trim().length > 0
            ? line.unitReceived.trim().slice(0, 10)
            : null;

        insertLoadItemStmt.run(
          crypto.randomUUID(),
          loadId,
          productId,
          productName,
          line.quantity,
          unitReceived,
          intOrNull(line.quantityUnits),
          intOrNull(line.packSize),
          intOrNull(line.unitPriceCents),
          now
        );

        const stockRow = findStockRowStmt.get(mainZoneId, productId) as
          | { id: string; quantity: number }
          | undefined;
        if (stockRow) {
          updateStockRowStmt.run(stockRow.quantity + line.quantity, now, stockRow.id);
        } else {
          insertStockRowStmt.run(
            crypto.randomUUID(),
            tenantId,
            mainZoneId,
            productId,
            line.quantity,
            now
          );
        }

        // Storico movimenti — Step 17: ogni riga del carico genera un movimento LOAD
        // verso il magazzino centrale, source_id = loadId per tracciabilità.
        stockMovementsRepo.insertSync({
          tenantId,
          type: "LOAD",
          productId,
          fromZoneId: null,
          toZoneId: mainZoneId,
          quantity: line.quantity,
          reason: null,
          note: null,
          sourceType: "stock_load",
          sourceId: loadId,
          actorUserId: userId,
          createdAt: now,
        });

        totalItems += 1;
        totalQuantity += line.quantity;
      }

      sqliteDb
        .prepare(`UPDATE stock_loads SET total_items = ?, total_quantity = ? WHERE id = ?`)
        .run(totalItems, totalQuantity, loadId);

      // Audit (atomico nella tx): carico creato
      insertAuditSync({
        tenantId,
        actorUserId: userId,
        action: "stock_load.created",
        entityType: "stock_load",
        entityId: loadId,
        meta: {
          supplierName: supV.value,
          documentRef: docV.value,
          totalItems,
          totalQuantity,
          lineCount: payload.lines.length,
          // G-08: applicazione di un suggerimento AI su azione esplicita → l'audit
          // porta il riferimento alla riga ai_requests.
          aiRequestId: aiRequestIdValue,
        },
        createdAt: now,
      });
    });

    runTx();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.startsWith("__PRODUCT_DUP__:")) {
      return {
        ok: false,
        code: STOCK_LOAD_ERROR_CODES.PRODUCT_DUPLICATE_NAME,
        message: msg.replace("__PRODUCT_DUP__:", ""),
      };
    }
    if (msg.startsWith("__PRODUCT_NF__:")) {
      return {
        ok: false,
        code: STOCK_LOAD_ERROR_CODES.PRODUCT_NOT_FOUND,
        message: msg.replace("__PRODUCT_NF__:", ""),
      };
    }
    // Errore generico (es. CHECK SQL violato, problema FS, etc.)
    return {
      ok: false,
      code: STOCK_LOAD_ERROR_CODES.INTERNAL,
      message: `Errore durante il salvataggio del carico: ${msg}`,
    };
  }

  const created = await stockLoadsRepo.getByIdAndTenant(loadId, tenantId);
  if (!created) {
    return { ok: false, code: STOCK_LOAD_ERROR_CODES.INTERNAL, message: "Carico non recuperabile dopo creazione" };
  }
  return { ok: true, data: created };
}

// --- Update metadata (testata) ---

export type UpdateLoadPayload = {
  supplierName?: string | null;
  documentRef?: string | null;
  notes?: string | null;
};

export async function updateLoadMetadata(
  tenantId: string,
  loadId: string,
  payload: UpdateLoadPayload
): Promise<
  | { ok: true; data: StockLoad }
  | { ok: false; code: StockLoadErrorCode; message: string }
> {
  const existing = await stockLoadsRepo.getByIdAndTenant(loadId, tenantId);
  if (!existing) {
    return { ok: false, code: STOCK_LOAD_ERROR_CODES.LOAD_NOT_FOUND, message: "Carico non trovato" };
  }

  const patch: import("@/repos/stock-loads.repo").StockLoadMetadataPatch = {};

  if (payload.supplierName !== undefined) {
    const v = validateOptionalText(payload.supplierName, "Il fornitore", SUPPLIER_MAX);
    if (!v.ok) return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: v.message };
    patch.supplierName = v.value;
  }
  if (payload.documentRef !== undefined) {
    const v = validateOptionalText(payload.documentRef, "Il numero bolla", DOCREF_MAX);
    if (!v.ok) return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: v.message };
    patch.documentRef = v.value;
  }
  if (payload.notes !== undefined) {
    const v = validateOptionalText(payload.notes, "Le note", NOTES_MAX);
    if (!v.ok) return { ok: false, code: STOCK_LOAD_ERROR_CODES.BAD_REQUEST, message: v.message };
    patch.notes = v.value;
  }

  await stockLoadsRepo.updateLoadMetadata(loadId, tenantId, patch);

  const updated = await stockLoadsRepo.getByIdAndTenant(loadId, tenantId);
  if (!updated) {
    return { ok: false, code: STOCK_LOAD_ERROR_CODES.INTERNAL, message: "Carico non recuperabile dopo update" };
  }
  return { ok: true, data: updated };
}

// --- Delete con reconcile sullo stock ---

/**
 * Elimina un carico SOLO se per ogni riga la merce caricata è ancora interamente nel
 * magazzino centrale (centrale.quantity >= riga.quantity, qty_reserved == 0).
 * Se anche una sola unità è già stata smistata/impegnata → 409 LOAD_NOT_REVERSIBLE.
 *
 * In transazione atomica: decrementa quantity dal centrale + DELETE stock_loads (cascade su items).
 */
export async function deleteLoad(
  tenantId: string,
  loadId: string,
  actorUserId: string
): Promise<
  | { ok: true }
  | { ok: false; code: StockLoadErrorCode; message: string; blockingProductName?: string }
> {
  const existing = await stockLoadsRepo.getByIdAndTenant(loadId, tenantId);
  if (!existing) {
    return { ok: false, code: STOCK_LOAD_ERROR_CODES.LOAD_NOT_FOUND, message: "Carico non trovato" };
  }

  const items = await stockLoadsRepo.listItemsByLoadId(loadId);
  if (items.length === 0) {
    // Carico senza righe: hard delete diretto (in tx per audit atomico)
    const nowEmpty = new Date().toISOString();
    const runEmptyTx = sqliteDb.transaction(() => {
      sqliteDb.prepare(`DELETE FROM stock_loads WHERE id = ? AND tenant_id = ?`).run(loadId, tenantId);
      insertAuditSync({
        tenantId,
        actorUserId,
        action: "stock_load.deleted",
        entityType: "stock_load",
        entityId: loadId,
        meta: {
          supplierName: existing.supplierName,
          documentRef: existing.documentRef,
          emptyLoad: true,
        },
        createdAt: nowEmpty,
      });
    });
    runEmptyTx();
    return { ok: true };
  }

  const mainRes = await warehouseService.ensureMainWarehouse(tenantId);
  if (!mainRes.ok) {
    return {
      ok: false,
      code: STOCK_LOAD_ERROR_CODES.NO_LOCATION_AVAILABLE,
      message: "Magazzino centrale non disponibile",
    };
  }
  const mainZoneId = mainRes.data.id;

  // Aggrega per productId (un carico può avere più righe sullo stesso prodotto)
  const requiredByProduct = new Map<string, { qty: number; name: string }>();
  for (const it of items) {
    const cur = requiredByProduct.get(it.productId);
    if (cur) {
      cur.qty += it.quantity;
    } else {
      requiredByProduct.set(it.productId, { qty: it.quantity, name: it.productNameSnapshot });
    }
  }

  // Pre-check: per ogni prodotto del carico, il centrale deve avere ancora le unità intatte.
  const checkStmt = sqliteDb.prepare(
    `SELECT quantity, qty_reserved FROM warehouse_stock WHERE zone_id = ? AND product_id = ?`
  );
  for (const [productId, { qty, name }] of requiredByProduct) {
    const row = checkStmt.get(mainZoneId, productId) as
      | { quantity: number; qty_reserved: number }
      | undefined;
    if (!row) {
      return {
        ok: false,
        code: STOCK_LOAD_ERROR_CODES.LOAD_NOT_REVERSIBLE,
        message: `Impossibile eliminare: "${name}" non è più nel magazzino centrale.`,
        blockingProductName: name,
      };
    }
    if (row.qty_reserved > 0) {
      return {
        ok: false,
        code: STOCK_LOAD_ERROR_CODES.LOAD_NOT_REVERSIBLE,
        message: `Impossibile eliminare: "${name}" è impegnato in ordini. Annulla gli ordini prima.`,
        blockingProductName: name,
      };
    }
    if (row.quantity < qty) {
      return {
        ok: false,
        code: STOCK_LOAD_ERROR_CODES.LOAD_NOT_REVERSIBLE,
        message: `Impossibile eliminare: di "${name}" sono già stati consumati o smistati ${qty - row.quantity} unità. Lo storico del carico non può essere annullato.`,
        blockingProductName: name,
      };
    }
  }

  // Tutto OK: transazione sync, scala dal centrale + DELETE carico
  const now = new Date().toISOString();
  const decrementStmt = sqliteDb.prepare(
    `UPDATE warehouse_stock SET quantity = quantity - ?, updated_at = ? WHERE zone_id = ? AND product_id = ?`
  );
  let totalQuantityRemoved = 0;
  for (const [, { qty }] of requiredByProduct) {
    totalQuantityRemoved += qty;
  }
  const runTx = sqliteDb.transaction(() => {
    for (const [productId, { qty }] of requiredByProduct) {
      decrementStmt.run(qty, now, mainZoneId, productId);
    }
    sqliteDb.prepare(`DELETE FROM stock_loads WHERE id = ? AND tenant_id = ?`).run(loadId, tenantId);

    // Audit (atomico nella tx): carico eliminato con reverse stock
    insertAuditSync({
      tenantId,
      actorUserId,
      action: "stock_load.deleted",
      entityType: "stock_load",
      entityId: loadId,
      meta: {
        supplierName: existing.supplierName,
        documentRef: existing.documentRef,
        emptyLoad: false,
        productCount: requiredByProduct.size,
        totalQuantityRemoved,
      },
      createdAt: now,
    });
  });
  runTx();

  return { ok: true };
}
