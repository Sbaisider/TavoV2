import * as productsRepo from "@/repos/products.repo";
import { isProductCategory } from "@/lib/products/categories";
import type { Product } from "@/db/schema";

// --- Error codes (allineati a pattern Tavò: SCREAMING_SNAKE_CASE, mappati a HTTP via http-status-for-code) ---
export const PRODUCT_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  NOT_FOUND: "PRODUCT_NOT_FOUND",
  DUPLICATE_NAME: "DUPLICATE_PRODUCT_NAME",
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

function validateName(name: unknown): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof name !== "string") return { ok: false, message: "Il nome è obbligatorio" };
  const trimmed = name.trim();
  if (trimmed.length < NAME_MIN) return { ok: false, message: "Il nome è obbligatorio" };
  if (trimmed.length > NAME_MAX) return { ok: false, message: `Il nome non può superare ${NAME_MAX} caratteri` };
  return { ok: true, value: trimmed };
}

function validateCategory(category: unknown): { ok: true; value: string } | { ok: false; message: string } {
  if (!isProductCategory(category)) return { ok: false, message: "Categoria non valida" };
  return { ok: true, value: category };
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

// --- Use cases ---

export async function listProducts(
  tenantId: string,
  opts: { activeOnly?: boolean } = {}
): Promise<Product[]> {
  return productsRepo.listByTenantId(tenantId, opts);
}

export type CreateProductPayload = {
  name: string;
  category: string;
  defaultPriceCents: number;
  sortOrder?: number;
};

export async function createProduct(
  tenantId: string,
  payload: CreateProductPayload
): Promise<{ ok: true; data: Product } | { ok: false; code: ProductErrorCode; message: string }> {
  const nameV = validateName(payload.name);
  if (!nameV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: nameV.message };

  const catV = validateCategory(payload.category);
  if (!catV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: catV.message };

  const priceV = validatePrice(payload.defaultPriceCents);
  if (!priceV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: priceV.message };

  const sortV = validateSortOrder(payload.sortOrder);
  if (!sortV.ok) return { ok: false, code: PRODUCT_ERROR_CODES.BAD_REQUEST, message: sortV.message };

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
    defaultPriceCents: priceV.value,
    sortOrder: sortV.value,
    createdAt: now,
    updatedAt: now,
  });

  // Re-fetch per dati coerenti (active=true, default sortOrder applicati).
  const created = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!created) {
    // Estremamente improbabile, ma per safety di tipo
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non recuperabile dopo creazione" };
  }
  return { ok: true, data: created };
}

export type UpdateProductPayload = Partial<CreateProductPayload>;

export async function updateProduct(
  tenantId: string,
  id: string,
  payload: UpdateProductPayload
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
    const catV = validateCategory(payload.category);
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

  const now = new Date().toISOString();
  await productsRepo.updateProduct(id, tenantId, patch, now);

  const updated = await productsRepo.getByIdAndTenant(id, tenantId);
  if (!updated) {
    return { ok: false, code: PRODUCT_ERROR_CODES.NOT_FOUND, message: "Prodotto non recuperabile dopo update" };
  }
  return { ok: true, data: updated };
}

export async function archiveProduct(
  tenantId: string,
  id: string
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
  return { ok: true, data: updated };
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
