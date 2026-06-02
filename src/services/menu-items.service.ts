import * as menuItemsRepo from "@/repos/menu-items.repo";
import * as menusRepo from "@/repos/menus.repo";
import * as productsRepo from "@/repos/products.repo";
import type { MenuItem, Product } from "@/db/schema";

export const MENU_ITEM_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  MENU_NOT_FOUND: "MENU_NOT_FOUND",
  PRODUCT_NOT_FOUND: "PRODUCT_NOT_FOUND",
  ITEM_NOT_FOUND: "MENU_ITEM_NOT_FOUND",
  DUPLICATE: "MENU_ITEM_DUPLICATE",
  MENU_ARCHIVED: "MENU_ARCHIVED",
} as const;

export type MenuItemErrorCode = (typeof MENU_ITEM_ERROR_CODES)[keyof typeof MENU_ITEM_ERROR_CODES];

export function getHttpStatusForMenuItemErrorCode(code: MenuItemErrorCode): number {
  switch (code) {
    case MENU_ITEM_ERROR_CODES.BAD_REQUEST:
      return 400;
    case MENU_ITEM_ERROR_CODES.MENU_NOT_FOUND:
    case MENU_ITEM_ERROR_CODES.PRODUCT_NOT_FOUND:
    case MENU_ITEM_ERROR_CODES.ITEM_NOT_FOUND:
      return 404;
    case MENU_ITEM_ERROR_CODES.DUPLICATE:
    case MENU_ITEM_ERROR_CODES.MENU_ARCHIVED:
      return 409;
    default:
      return 500;
  }
}

const PRICE_MIN = 0;
const PRICE_MAX = 100_000_00; // €100k

function validatePrice(cents: unknown): { ok: true; value: number } | { ok: false; message: string } {
  if (typeof cents !== "number" || !Number.isInteger(cents)) {
    return { ok: false, message: "Il prezzo deve essere un numero intero (centesimi)" };
  }
  if (cents < PRICE_MIN) return { ok: false, message: "Il prezzo non può essere negativo" };
  if (cents > PRICE_MAX) return { ok: false, message: "Il prezzo supera il limite consentito" };
  return { ok: true, value: cents };
}

export async function listMenuItems(menuId: string) {
  return menuItemsRepo.listByMenuId(menuId);
}

export async function listProductsNotInMenu(
  tenantId: string,
  menuId: string
): Promise<Product[]> {
  return menuItemsRepo.listProductsNotInMenu(tenantId, menuId, true);
}

export async function addMenuItem(
  tenantId: string,
  menuId: string,
  payload: { productId: string; priceCents: number; isVisible?: boolean }
): Promise<{ ok: true; data: MenuItem } | { ok: false; code: MenuItemErrorCode; message: string }> {
  const menu = await menusRepo.getByIdAndTenant(menuId, tenantId);
  if (!menu) return { ok: false, code: MENU_ITEM_ERROR_CODES.MENU_NOT_FOUND, message: "Menù non trovato" };
  if (menu.archivedAt) {
    return { ok: false, code: MENU_ITEM_ERROR_CODES.MENU_ARCHIVED, message: "Menù archiviato" };
  }
  if (typeof payload.productId !== "string" || !payload.productId.trim()) {
    return { ok: false, code: MENU_ITEM_ERROR_CODES.BAD_REQUEST, message: "productId obbligatorio" };
  }
  const product = await productsRepo.getByIdAndTenant(payload.productId, tenantId);
  if (!product) return { ok: false, code: MENU_ITEM_ERROR_CODES.PRODUCT_NOT_FOUND, message: "Prodotto non trovato" };

  const priceV = validatePrice(payload.priceCents);
  if (!priceV.ok) return { ok: false, code: MENU_ITEM_ERROR_CODES.BAD_REQUEST, message: priceV.message };

  const dup = await menuItemsRepo.findByMenuAndProduct(menuId, payload.productId);
  if (dup) {
    return { ok: false, code: MENU_ITEM_ERROR_CODES.DUPLICATE, message: "Prodotto già presente in questo menù" };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await menuItemsRepo.insertMenuItem({
    id,
    tenantId,
    menuId,
    productId: payload.productId,
    priceCents: priceV.value,
    isVisible: payload.isVisible ?? true,
    sortOrder: product.sortOrder,
    createdAt: now,
    updatedAt: now,
  });
  const created = await menuItemsRepo.getByIdAndTenant(id, tenantId);
  if (!created) {
    return { ok: false, code: MENU_ITEM_ERROR_CODES.ITEM_NOT_FOUND, message: "Voce non recuperabile dopo creazione" };
  }
  return { ok: true, data: created };
}

export async function updateMenuItem(
  tenantId: string,
  itemId: string,
  payload: { priceCents?: number; isVisible?: boolean }
): Promise<{ ok: true; data: MenuItem } | { ok: false; code: MenuItemErrorCode; message: string }> {
  const existing = await menuItemsRepo.getByIdAndTenant(itemId, tenantId);
  if (!existing) return { ok: false, code: MENU_ITEM_ERROR_CODES.ITEM_NOT_FOUND, message: "Voce menù non trovata" };

  const patch: { priceCents?: number; isVisible?: boolean } = {};
  if (payload.priceCents !== undefined) {
    const priceV = validatePrice(payload.priceCents);
    if (!priceV.ok) return { ok: false, code: MENU_ITEM_ERROR_CODES.BAD_REQUEST, message: priceV.message };
    patch.priceCents = priceV.value;
  }
  if (payload.isVisible !== undefined) {
    if (typeof payload.isVisible !== "boolean") {
      return { ok: false, code: MENU_ITEM_ERROR_CODES.BAD_REQUEST, message: "isVisible deve essere booleano" };
    }
    patch.isVisible = payload.isVisible;
  }

  const now = new Date().toISOString();
  await menuItemsRepo.updateMenuItem(itemId, tenantId, patch, now);
  const updated = await menuItemsRepo.getByIdAndTenant(itemId, tenantId);
  if (!updated) return { ok: false, code: MENU_ITEM_ERROR_CODES.ITEM_NOT_FOUND, message: "Voce non recuperabile" };
  return { ok: true, data: updated };
}

export async function removeMenuItem(
  tenantId: string,
  itemId: string
): Promise<{ ok: true } | { ok: false; code: MenuItemErrorCode; message: string }> {
  const existing = await menuItemsRepo.getByIdAndTenant(itemId, tenantId);
  if (!existing) return { ok: false, code: MENU_ITEM_ERROR_CODES.ITEM_NOT_FOUND, message: "Voce menù non trovata" };
  await menuItemsRepo.deleteMenuItem(itemId, tenantId);
  return { ok: true };
}
