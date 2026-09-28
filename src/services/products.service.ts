import "server-only";
import { db } from "@/db";
import { auditLog, eventOrderItems, stockLoadItems } from "@/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import * as productsRepo from "@/repos/products.repo";
import * as productCategoriesRepo from "@/repos/product-categories.repo";
import type { Product } from "@/db/schema";

// --- Error codes (allineati a pattern Tavò: SCREAMING_SNAKE_CASE, mappati a HTTP via http-status-for-code) ---
export const PRODUCT_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  NOT_FOUND: "PRODUCT_NOT_FOUND",
  DUPLICATE_NAME: "DUPLICATE_PRODUCT_NAME",
  PRODUCT_IN_USE: "PRODUCT_IN_USE",
} as const;

export type ProductErrorCode = (typeof PRODUCT_ERROR_CODES)[keyof typeof PRODUCT_ERROR_CODES];

export type ProductServiceResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true; data: T })
  | { ok: false; code: ProductErrorCode; message: string };

/** Mappa codici errore a HTTP status. Pattern analogo a getHttpStatusForAppErrorCode (cambusa). */
export function getHttpStatusForProductErrorCode(code: ProductErrorCode): number {
  switch (code) {
    case PRODUCT_ERROR_CODES.BAD_REQUEST:
      return 400;
    case PRODUCT_ERROR_CODES.NOT_FOUND:
      return 404;
    case PRODUCT_ERROR_CODES.DUPLICATE_NAME:
    case PRODUCT_ERROR_CODES.PRODUCT_IN_USE:
      return 409;
    default:
      return 500;
  }
}

// --- Validazione payload ---

const NAME_MIN = 1;
const NAME_MAX = 120;
const PRICE_MIN = 0;
const PRICE_MAX = 100_000_00; // €100.000 in centesimi: limite di sanità
const DESCRIPTION_MAX = 500;
const VOLUME_LABEL_MAX = 30;
const NOTES_MAX = 1000;
const PACK_SIZE_MAX = 10_000; // limite di sanità (bicchierini in cartoni grossi)

function validateName(name: unknown): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof name !== "string") return { ok: false, message: "Il nome è obbligatorio" };
  const trimmed = name.trim();
  if (trimmed.length < NAME_MIN) return { ok: false, message: "Il nome è obbligatorio" };
  if (trimmed.length > NAME_MAX) return { ok: false, message: `Il nome non può superare ${NAME_MAX} caratteri` };
  return { ok: true, value: trimmed };
}

/**
 * Validazione categoria contro la tabella `product_categories` del tenant (DB).
 * Accetta solo categorie ATTIVE. Se la categoria non esiste o è archiviata → BAD_REQUEST.
 */
async function validateCategoryAgainstDb(
  tenantId: string,
  category: unknown
): Promise<{ ok: true; value: string } | { ok: false; message: string }> {
  if (typeof category !== "string" || category.trim().length === 0) {
    return { ok: false, message: "Categoria obbligatoria" };
  }
  const trimmed = category.trim();
  const dup = await productCategoriesRepo.findByNameAndTenantId(tenantId, trimmed);
  if (!dup) {
    return { ok: false, message: `Categoria "${trimmed}" non trovata. Crea la categoria in Magazzino → Categorie.` };
  }
  return { ok: true, value: trimmed };
}

function validatePrice(cents: unknown): { ok: true; value: number } | { ok: false; message: string } {
  if (typeof cents !== "number" || !Number.isInteger(cents)) {
    return { ok: false, message: "Il prezzo deve essere un numero intero (centesimi)" };
  }
  if (cents < PRICE_MIN) return { ok: false, message: "Il prezzo non può essere negativo" };
  if (cents > PRICE_MAX) return { ok: false, message: "Il prezzo supera il limite consentito" };
  return { ok: true, value: cents };
}

function validateSortOrder(value: unknown): { ok: true; value: number } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, value: 0 };
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { ok: false, message: "L'ordine deve essere un numero intero" };
  }
  return { ok: true, value };
}

/**
 * Pezzi per cassa/cartone. Accetta null/undefined (→ null = singolo).
 * Se passato, deve essere intero ≥ 1 e ≤ PACK_SIZE_MAX.
 */
function validatePackSize(
  value: unknown
): { ok: true; value: number | null } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { ok: false, message: "I pezzi per cassa devono essere un numero intero" };
  }
  if (value < 1) {
    return { ok: false, message: "I pezzi per cassa devono essere ≥ 1 (lascia vuoto per prodotto singolo)" };
  }
  if (value > PACK_SIZE_MAX) {
    return { ok: false, message: `I pezzi per cassa non possono superare ${PACK_SIZE_MAX}` };
  }
  return { ok: true, value };
}

/**
 * Valida un campo testo opzionale (description/notes/volume_label).
 * Accetta string, null o undefined. Trim e ritorna null per stringhe vuote.
 */
function validateOptionalText(
  value: unknown,
  fieldLabel: string,
  maxLength: number
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, message: `${fieldLabel}: tipo non valido` };
  const trimmed = value.trim();
  if (trimmed.length === 0) return { ok: true, value: null };
  if (trimmed.length > maxLength) return { ok: false, message: `${fieldLabel} non può superare ${maxLength} caratteri` };
  return { ok: true, value: trimmed };
}

// --- Use cases ---

export async function listProducts(
  tenantId: string,
  opts: { activeOnly?: boolean; menuVisibleOnly?: boolean } = {}
): Promise<Product[]> {
  return productsRepo.listByTenantId(tenantId, opts);
}

/**
 * Lista dei prodotti **in menù** del tenant (Ondata 2B), raggruppati per categoria.
 * Filtra: active=true AND menuVisible=true. Ordinamento dentro ogni categoria
 * = `sortOrder` ASC, poi `name` ASC (eredita da listByTenantId).
 *
 * Restituisce un array di gruppi `{ category, items }` per rendering UI coerente.
 * L'ordine dei gruppi segue l'ordine alfabetico delle categorie del catalogo
 * (`product_categories.name ASC`) — stessa convenzione del Catalogo Magazzino.
 */
export async function listMenuGroupedByCategory(
  tenantId: string
): Promise<Array<{ category: string; items: Product[] }>> {
  const items = await productsRepo.listByTenantId(tenantId, {
    activeOnly: true,
    menuVisibleOnly: true,
  });
  const groups = new Map<string, Product[]>();
  for (const p of items) {
    if (!groups.has(p.category)) groups.set(p.category, []);
    groups.get(p.category)!.push(p);
  }
  const categories = [...groups.keys()].sort((a, b) => a.localeCompare(b, "it"));
  return categories.map((category) => ({ category, items: groups.get(category)! }));
}

export type CreateProductPayload = {
  name: string;
  category: string;
  /** Opzionale: se non passato, parte da 0 e verrà impostato dalla futura pagina Menù. */
  defaultPriceCents?: number;
  sortOrder?: number;
  description?: string | null;
  volumeLabel?: string | null;
  notes?: string | null;
  /**
   * Pezzi per cassa/cartone (opz.): null = singolo. Quando l'inventario arriva
   * in CT, il carico calcola totale = quantity × packSize. Migration 0048.
   */
  packSize?: number | null;
};

export async function createProduct(
  tenantId: string,
  payload: CreateProductPayload,
  actorUserId: string
): Promise<{ ok: true; data: Product } | { ok: false; code: ProductErrorCode; message: string }> {
  const nameV = validateName(payload.name);
  if (!nameV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: nameV.message };

  const catV = await validateCategoryAgainstDb(tenantId, payload.category);
  if (!catV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: catV.message };

  // Prezzo opzionale: se non passato, default 0 (verrà settato dalla pagina Menù futura).
  let priceCents = 0;
  if (payload.defaultPriceCents !== undefined) {
    const priceV = validatePrice(payload.defaultPriceCents);
    if (!priceV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: priceV.message };
    priceCents = priceV.value;
  }

  const sortV = validateSortOrder(payload.sortOrder);
  if (!sortV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: sortV.message };

  const descV = validateOptionalText(payload.description, "La descrizione", DESCRIPTION_MAX);
  if (!descV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: descV.message };

  const volV = validateOptionalText(payload.volumeLabel, "Il litraggio", VOLUME_LABEL_MAX);
  if (!volV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: volV.message };

  const notesV = validateOptionalText(payload.notes, "Le note", NOTES_MAX);
  if (!notesV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: notesV.message };

  const packV = validatePackSize(payload.packSize);
  if (!packV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: packV.message };

  const dup = await productsRepo.findActiveByNameAndTenantId(tenantId, nameV.value);
  if (dup) {
    return {
      ok: false,
      code: PRODUCT_ERROR_CODES.DUPLICATE_NAME,
      message: "Un prodotto attivo con questo nome esiste già",
    };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await productsRepo.insertProduct({
    id,
    tenantId,
    name: nameV.value,
    category: catV.value,
    defaultPriceCents: priceCents,
    sortOrder: sortV.value,
    description: descV.value,
    volumeLabel: volV.value,
    packSize: packV.value,
    notes: notesV.value,
    createdAt: now,
    updatedAt: now,
  });

  // Re-fetch per dati coerenti (active=true, default sortOrder applicati).
  const created = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!created) {
    // Estremamente improbabile, ma per safety di tipo
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non recuperabile dopo creazione" };
  }

  // Audit best-effort: non blocca mai la creazione.
  try {
    await db.insert(auditLog).values({
      id: randomUUID(),
      tenantId,
      actorUserId,
      action: "product.created",
      entityType: "product",
      entityId: created.id,
      metaJson: JSON.stringify({
        name: created.name,
        category: created.category,
        defaultPriceCents: created.defaultPriceCents,
        packSize: created.packSize,
        menuVisible: created.menuVisible,
      }),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("[auditLog] product.created failed (best-effort)", err);
  }

  return { ok: true, data: created };
}

export type UpdateProductPayload = Partial<CreateProductPayload>;

/**
 * Aggiorna SOLO l'image_url di un prodotto (chiamato dal route handler upload foto
 * dopo aver salvato il file su filesystem). Passare null per rimuovere l'immagine.
 */
export async function setProductImage(
  tenantId: string,
  id: string,
  imageUrl: string | null
): Promise<{ ok: true; data: Product } | { ok: false; code: ProductErrorCode; message: string }> {
  const existing = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!existing) {
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non trovato" };
  }
  const now = new Date().toISOString();
  await productsRepo.setImageUrl(id, tenantId, imageUrl, now);
  const updated = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!updated) {
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non recuperabile dopo update immagine" };
  }
  return { ok: true, data: updated };
}

export async function updateProduct(
  tenantId: string,
  id: string,
  payload: UpdateProductPayload,
  actorUserId: string
): Promise<{ ok: true; data: Product } | { ok: false; code: ProductErrorCode; message: string }> {
  const existing = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!existing) {
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non trovato" };
  }

  const patch: productsRepo.ProductPatch = {};

  if (payload.name !== undefined) {
    const nameV = validateName(payload.name);
    if (!nameV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: nameV.message };
    // Duplicate check solo se cambia
    if (nameV.value !== existing.name) {
      const dup = await productsRepo.findActiveByNameAndTenantId(tenantId, nameV.value, id);
      if (dup) {
        return {
          ok: false,
          code: PRODUCT_ERROR_CODES.DUPLICATE_NAME,
          message: "Un prodotto attivo con questo nome esiste già",
        };
      }
    }
    patch.name = nameV.value;
  }

  if (payload.category !== undefined) {
    const catV = await validateCategoryAgainstDb(tenantId, payload.category);
    if (!catV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: catV.message };
    patch.category = catV.value;
  }

  if (payload.defaultPriceCents !== undefined) {
    const priceV = validatePrice(payload.defaultPriceCents);
    if (!priceV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: priceV.message };
    patch.defaultPriceCents = priceV.value;
  }

  if (payload.sortOrder !== undefined) {
    const sortV = validateSortOrder(payload.sortOrder);
    if (!sortV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: sortV.message };
    patch.sortOrder = sortV.value;
  }

  if (payload.description !== undefined) {
    const descV = validateOptionalText(payload.description, "La descrizione", DESCRIPTION_MAX);
    if (!descV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: descV.message };
    patch.description = descV.value;
  }

  if (payload.volumeLabel !== undefined) {
    const volV = validateOptionalText(payload.volumeLabel, "Il litraggio", VOLUME_LABEL_MAX);
    if (!volV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: volV.message };
    patch.volumeLabel = volV.value;
  }

  if (payload.notes !== undefined) {
    const notesV = validateOptionalText(payload.notes, "Le note", NOTES_MAX);
    if (!notesV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: notesV.message };
    patch.notes = notesV.value;
  }

  if (payload.packSize !== undefined) {
    const packV = validatePackSize(payload.packSize);
    if (!packV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: packV.message };
    patch.packSize = packV.value;
  }

  const now = new Date().toISOString();
  await productsRepo.updateProduct(id, tenantId, patch, now);

  const updated = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!updated) {
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non recuperabile dopo update" };
  }

  // Audit best-effort: salta se la patch è vuota (nessuna modifica reale).
  const changedFields = Object.keys(patch);
  if (changedFields.length > 0) {
    try {
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      for (const k of changedFields) {
        before[k] = (existing as Record<string, unknown>)[k];
        after[k] = (updated as Record<string, unknown>)[k];
      }
      await db.insert(auditLog).values({
        id: randomUUID(),
        tenantId,
        actorUserId,
        action: "product.updated",
        entityType: "product",
        entityId: id,
        metaJson: JSON.stringify({ changedFields, before, after }),
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      console.warn("[auditLog] product.updated failed (best-effort)", err);
    }
  }

  return { ok: true, data: updated };
}

/**
 * Toggle veloce della visibilità menù (Ondata 2B). Non passa per `updateProduct`
 * perché la regola è single-column update senza validazione prezzo/categoria/...
 * Idempotente: se lo stato è già quello richiesto, nessuna scrittura.
 */
export async function setMenuVisibility(
  tenantId: string,
  id: string,
  menuVisible: boolean
): Promise<{ ok: true; data: Product } | { ok: false; code: ProductErrorCode; message: string }> {
  const existing = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!existing) {
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non trovato" };
  }
  if (existing.menuVisible === menuVisible) {
    return { ok: true, data: existing };
  }
  const now = new Date().toISOString();
  await productsRepo.setMenuVisible(id, tenantId, menuVisible, now);
  const updated = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!updated) {
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non recuperabile dopo update" };
  }
  return { ok: true, data: updated };
}

export async function archiveProduct(
  tenantId: string,
  id: string,
  actorUserId: string
): Promise<{ ok: true; data: Product } | { ok: false; code: ProductErrorCode; message: string }> {
  const existing = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!existing) {
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non trovato" };
  }
  if (!existing.active) {
    return { ok: true, data: existing }; // idempotente
  }
  const now = new Date().toISOString();
  await productsRepo.setActive(id, tenantId, false, now);
  const updated = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!updated) return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non recuperabile" };

  // Audit best-effort: solo su archiviazione effettiva (no-op idempotente già escluso sopra).
  try {
    await db.insert(auditLog).values({
      id: randomUUID(),
      tenantId,
      actorUserId,
      action: "product.archived",
      entityType: "product",
      entityId: id,
      metaJson: JSON.stringify({ name: existing.name, category: existing.category }),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("[auditLog] product.archived failed (best-effort)", err);
  }

  return { ok: true, data: updated };
}

/**
 * Hard delete del prodotto. Consentito SOLO se non è presente in alcun ordine storico
 * (`event_order_items`) né in alcun carico bolla storico (`stock_load_items`).
 * Altrimenti 409 `PRODUCT_IN_USE` con dettagli su quale tabella blocca. Lo stock
 * (`warehouse_stock`) viene rimosso in cascade se presente.
 */
export async function deleteProduct(
  tenantId: string,
  id: string
): Promise<
  | { ok: true }
  | { ok: false; code: ProductErrorCode; message: string; orderItemCount?: number; loadItemCount?: number }
> {
  const existing = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!existing) {
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non trovato" };
  }

  const orderRows = await db
    .select({ id: eventOrderItems.id })
    .from(eventOrderItems)
    .where(eq(eventOrderItems.productId, id));
  const orderItemCount = orderRows.length;

  const loadRows = await db
    .select({ id: stockLoadItems.id })
    .from(stockLoadItems)
    .where(eq(stockLoadItems.productId, id));
  const loadItemCount = loadRows.length;

  if (orderItemCount > 0 || loadItemCount > 0) {
    const parts: string[] = [];
    if (orderItemCount > 0) parts.push(`${orderItemCount} ${orderItemCount === 1 ? "riga ordine" : "righe ordini"}`);
    if (loadItemCount > 0) parts.push(`${loadItemCount} ${loadItemCount === 1 ? "riga di carico" : "righe di carichi"}`);
    return {
      ok: false,
      code: PRODUCT_ERROR_CODES.PRODUCT_IN_USE,
      message: `Impossibile eliminare: il prodotto è presente in ${parts.join(" e ")}. Archivialo invece di eliminarlo.`,
      orderItemCount,
      loadItemCount,
    };
  }

  await productsRepo.deleteProduct(id, tenantId);
  return { ok: true };
}

export async function restoreProduct(
  tenantId: string,
  id: string
): Promise<{ ok: true; data: Product } | { ok: false; code: ProductErrorCode; message: string }> {
  const existing = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!existing) {
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non trovato" };
  }
  if (existing.active) {
    return { ok: true, data: existing }; // idempotente
  }
  // Se ripristino e c'è già un prodotto attivo con lo stesso nome, blocca per coerenza
  const dup = await productsRepo.findActiveByNameAndTenantId(tenantId, existing.name, id);
  if (dup) {
    return {
      ok: false,
      code: PRODUCT_ERROR_CODES.DUPLICATE_NAME,
      message: "Esiste già un prodotto attivo con lo stesso nome — rinomina prima di ripristinare",
    };
  }
  const now = new Date().toISOString();
  await productsRepo.setActive(id, tenantId, true, now);
  const updated = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!updated) return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non recuperabile" };
  return { ok: true, data: updated };
}
