import "server-only";
/**
 * Service condiviso per categorie e litraggi prodotto (entrambe sono tassonomie semplici).
 * CRUD + check di "in uso" prima dell'eliminazione (blocco hard se ci sono prodotti che usano
 * la categoria/litraggio per nome/label).
 */
import * as productCategoriesRepo from "@/repos/product-categories.repo";
import * as productVolumesRepo from "@/repos/product-volumes.repo";
import type { ProductCategoryRow, ProductVolume } from "@/db/schema";

export const TAXONOMY_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  NOT_FOUND: "NOT_FOUND",
  DUPLICATE_NAME: "DUPLICATE_TAXONOMY_NAME",
  IN_USE: "TAXONOMY_IN_USE",
} as const;

export type TaxonomyErrorCode = (typeof TAXONOMY_ERROR_CODES)[keyof typeof TAXONOMY_ERROR_CODES];

export function getHttpStatusForTaxonomyErrorCode(code: TaxonomyErrorCode): number {
  switch (code) {
    case TAXONOMY_ERROR_CODES.BAD_REQUEST:
      return 400;
    case TAXONOMY_ERROR_CODES.NOT_FOUND:
      return 404;
    case TAXONOMY_ERROR_CODES.DUPLICATE_NAME:
    case TAXONOMY_ERROR_CODES.IN_USE:
      return 409;
    default:
      return 500;
  }
}

const NAME_MIN = 1;
const NAME_MAX = 40;

function validateName(value: unknown, label: string): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof value !== "string") return { ok: false, message: `${label} è obbligatorio` };
  const trimmed = value.trim();
  if (trimmed.length < NAME_MIN) return { ok: false, message: `${label} è obbligatorio` };
  if (trimmed.length > NAME_MAX) return { ok: false, message: `${label} non può superare ${NAME_MAX} caratteri` };
  return { ok: true, value: trimmed };
}

function validateSortOrder(value: unknown): { ok: true; value: number } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, value: 0 };
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { ok: false, message: "Ordine deve essere intero" };
  }
  return { ok: true, value };
}

// ============================================================================
// CATEGORIE
// ============================================================================

export type CategoryPayload = { name: string; sortOrder?: number };

export async function listCategories(
  tenantId: string,
  opts: { activeOnly?: boolean } = {}
): Promise<ProductCategoryRow[]> {
  return productCategoriesRepo.listByTenantId(tenantId, opts);
}

export async function createCategory(
  tenantId: string,
  payload: CategoryPayload
): Promise<
  | { ok: true; data: ProductCategoryRow }
  | { ok: false; code: TaxonomyErrorCode; message: string }
> {
  const nameV = validateName(payload.name, "Il nome categoria");
  if (!nameV.ok) return { ok: false, code: TAXONOMY_ERROR_CODES.BAD_REQUEST, message: nameV.message };

  const sortV = validateSortOrder(payload.sortOrder);
  if (!sortV.ok) return { ok: false, code: TAXONOMY_ERROR_CODES.BAD_REQUEST, message: sortV.message };

  const dup = await productCategoriesRepo.findByNameAndTenantId(tenantId, nameV.value);
  if (dup) {
    return { ok: false, code: TAXONOMY_ERROR_CODES.DUPLICATE_NAME, message: "Esiste già una categoria con questo nome" };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await productCategoriesRepo.insertCategory({
    id,
    tenantId,
    name: nameV.value,
    sortOrder: sortV.value,
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  const created = await productCategoriesRepo.getByIdAndTenant(id, tenantId);
  if (!created) return { ok: false, code: TAXONOMY_ERROR_CODES.NOT_FOUND, message: "Categoria non recuperabile" };
  return { ok: true, data: created };
}

export async function updateCategory(
  tenantId: string,
  id: string,
  payload: Partial<CategoryPayload>
): Promise<
  | { ok: true; data: ProductCategoryRow }
  | { ok: false; code: TaxonomyErrorCode; message: string }
> {
  const existing = await productCategoriesRepo.getByIdAndTenant(id, tenantId);
  if (!existing) return { ok: false, code: TAXONOMY_ERROR_CODES.NOT_FOUND, message: "Categoria non trovata" };

  const patch: productCategoriesRepo.ProductCategoryPatch = {};

  if (payload.name !== undefined) {
    const nameV = validateName(payload.name, "Il nome categoria");
    if (!nameV.ok) return { ok: false, code: TAXONOMY_ERROR_CODES.BAD_REQUEST, message: nameV.message };
    if (nameV.value !== existing.name) {
      const dup = await productCategoriesRepo.findByNameAndTenantId(tenantId, nameV.value, id);
      if (dup) {
        return { ok: false, code: TAXONOMY_ERROR_CODES.DUPLICATE_NAME, message: "Esiste già una categoria con questo nome" };
      }
    }
    patch.name = nameV.value;
  }
  if (payload.sortOrder !== undefined) {
    const sortV = validateSortOrder(payload.sortOrder);
    if (!sortV.ok) return { ok: false, code: TAXONOMY_ERROR_CODES.BAD_REQUEST, message: sortV.message };
    patch.sortOrder = sortV.value;
  }

  const now = new Date().toISOString();
  await productCategoriesRepo.updateCategory(id, tenantId, patch, now);

  const updated = await productCategoriesRepo.getByIdAndTenant(id, tenantId);
  if (!updated) return { ok: false, code: TAXONOMY_ERROR_CODES.NOT_FOUND, message: "Categoria non recuperabile" };
  return { ok: true, data: updated };
}

export async function deleteCategory(
  tenantId: string,
  id: string
): Promise<
  | { ok: true }
  | { ok: false; code: TaxonomyErrorCode; message: string; productCount?: number }
> {
  const existing = await productCategoriesRepo.getByIdAndTenant(id, tenantId);
  if (!existing) return { ok: false, code: TAXONOMY_ERROR_CODES.NOT_FOUND, message: "Categoria non trovata" };

  const productCount = await productCategoriesRepo.countProductsUsingCategoryName(tenantId, existing.name);
  if (productCount > 0) {
    return {
      ok: false,
      code: TAXONOMY_ERROR_CODES.IN_USE,
      message: `Impossibile eliminare: ${productCount} prodott${productCount === 1 ? "o usa" : "i usano"} questa categoria.`,
      productCount,
    };
  }

  await productCategoriesRepo.deleteCategory(id, tenantId);
  return { ok: true };
}

// ============================================================================
// LITRAGGI
// ============================================================================

export type VolumePayload = { label: string; sortOrder?: number };

export async function listVolumes(
  tenantId: string,
  opts: { activeOnly?: boolean } = {}
): Promise<ProductVolume[]> {
  return productVolumesRepo.listByTenantId(tenantId, opts);
}

export async function createVolume(
  tenantId: string,
  payload: VolumePayload
): Promise<
  | { ok: true; data: ProductVolume }
  | { ok: false; code: TaxonomyErrorCode; message: string }
> {
  const labV = validateName(payload.label, "Il litraggio");
  if (!labV.ok) return { ok: false, code: TAXONOMY_ERROR_CODES.BAD_REQUEST, message: labV.message };

  const sortV = validateSortOrder(payload.sortOrder);
  if (!sortV.ok) return { ok: false, code: TAXONOMY_ERROR_CODES.BAD_REQUEST, message: sortV.message };

  const dup = await productVolumesRepo.findByLabelAndTenantId(tenantId, labV.value);
  if (dup) {
    return { ok: false, code: TAXONOMY_ERROR_CODES.DUPLICATE_NAME, message: "Esiste già un litraggio con questa etichetta" };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await productVolumesRepo.insertVolume({
    id,
    tenantId,
    label: labV.value,
    sortOrder: sortV.value,
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  const created = await productVolumesRepo.getByIdAndTenant(id, tenantId);
  if (!created) return { ok: false, code: TAXONOMY_ERROR_CODES.NOT_FOUND, message: "Litraggio non recuperabile" };
  return { ok: true, data: created };
}

export async function updateVolume(
  tenantId: string,
  id: string,
  payload: Partial<VolumePayload>
): Promise<
  | { ok: true; data: ProductVolume }
  | { ok: false; code: TaxonomyErrorCode; message: string }
> {
  const existing = await productVolumesRepo.getByIdAndTenant(id, tenantId);
  if (!existing) return { ok: false, code: TAXONOMY_ERROR_CODES.NOT_FOUND, message: "Litraggio non trovato" };

  const patch: productVolumesRepo.ProductVolumePatch = {};

  if (payload.label !== undefined) {
    const labV = validateName(payload.label, "Il litraggio");
    if (!labV.ok) return { ok: false, code: TAXONOMY_ERROR_CODES.BAD_REQUEST, message: labV.message };
    if (labV.value !== existing.label) {
      const dup = await productVolumesRepo.findByLabelAndTenantId(tenantId, labV.value, id);
      if (dup) {
        return { ok: false, code: TAXONOMY_ERROR_CODES.DUPLICATE_NAME, message: "Esiste già un litraggio con questa etichetta" };
      }
    }
    patch.label = labV.value;
  }
  if (payload.sortOrder !== undefined) {
    const sortV = validateSortOrder(payload.sortOrder);
    if (!sortV.ok) return { ok: false, code: TAXONOMY_ERROR_CODES.BAD_REQUEST, message: sortV.message };
    patch.sortOrder = sortV.value;
  }

  const now = new Date().toISOString();
  await productVolumesRepo.updateVolume(id, tenantId, patch, now);

  const updated = await productVolumesRepo.getByIdAndTenant(id, tenantId);
  if (!updated) return { ok: false, code: TAXONOMY_ERROR_CODES.NOT_FOUND, message: "Litraggio non recuperabile" };
  return { ok: true, data: updated };
}

export async function deleteVolume(
  tenantId: string,
  id: string
): Promise<
  | { ok: true }
  | { ok: false; code: TaxonomyErrorCode; message: string; productCount?: number }
> {
  const existing = await productVolumesRepo.getByIdAndTenant(id, tenantId);
  if (!existing) return { ok: false, code: TAXONOMY_ERROR_CODES.NOT_FOUND, message: "Litraggio non trovato" };

  const productCount = await productVolumesRepo.countProductsUsingVolumeLabel(tenantId, existing.label);
  if (productCount > 0) {
    return {
      ok: false,
      code: TAXONOMY_ERROR_CODES.IN_USE,
      message: `Impossibile eliminare: ${productCount} prodott${productCount === 1 ? "o usa" : "i usano"} questo litraggio.`,
      productCount,
    };
  }

  await productVolumesRepo.deleteVolume(id, tenantId);
  return { ok: true };
}
