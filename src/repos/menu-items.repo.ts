import "server-only";
import { db } from "@/db";
import { menuItems, products } from "@/db/schema";
import { eq, and, asc } from "drizzle-orm";
import type { MenuItem, Product } from "@/db/schema";

export type InsertMenuItem = Pick<
  MenuItem,
  "id" | "tenantId" | "menuId" | "productId" | "priceCents" | "createdAt" | "updatedAt"
> & {
  sortOrder?: number;
  isVisible?: boolean;
};

export type MenuItemPatch = Partial<Pick<MenuItem, "priceCents" | "sortOrder" | "isVisible">>;

/**
 * Voce + dati prodotto joinati per la UI menù (Pagina Menù + composer ordini).
 * Il composer usa `productCategory`, `productImageUrl`, `productVolumeLabel`
 * per il dropdown. La pagina Menù idem.
 */
export type MenuItemWithProduct = MenuItem & {
  productName: string;
  productCategory: string;
  productImageUrl: string | null;
  productVolumeLabel: string | null;
  productActive: boolean;
};

/** List voci del menù, JOINate sui dati prodotto. Ordinate per sort_order prodotto, poi name. */
export async function listByMenuId(menuId: string): Promise<MenuItemWithProduct[]> {
  return db
    .select({
      id: menuItems.id,
      tenantId: menuItems.tenantId,
      menuId: menuItems.menuId,
      productId: menuItems.productId,
      priceCents: menuItems.priceCents,
      sortOrder: menuItems.sortOrder,
      isVisible: menuItems.isVisible,
      createdAt: menuItems.createdAt,
      updatedAt: menuItems.updatedAt,
      productName: products.name,
      productCategory: products.category,
      productImageUrl: products.imageUrl,
      productVolumeLabel: products.volumeLabel,
      productActive: products.active,
    })
    .from(menuItems)
    .innerJoin(products, eq(menuItems.productId, products.id))
    .where(eq(menuItems.menuId, menuId))
    // ME-B: ordine personalizzato per-menù (menu_items.sort_order), poi nome come tie-break.
    // Le voci nascono con sort_order = product.sort_order (vedi addMenuItem), quindi il
    // default resta l'ordine catalogo finché l'utente non riordina dalla Pagina Menù.
    .orderBy(asc(menuItems.sortOrder), asc(products.name));
}

/** Trova la voce per (menu, product) — usata per duplicate check. */
export async function findByMenuAndProduct(
  menuId: string,
  productId: string
): Promise<MenuItem | null> {
  const row = await db.query.menuItems.findFirst({
    where: and(eq(menuItems.menuId, menuId), eq(menuItems.productId, productId)),
  });
  return row ?? null;
}

export async function getByIdAndTenant(id: string, tenantId: string): Promise<MenuItem | null> {
  const row = await db.query.menuItems.findFirst({
    where: and(eq(menuItems.id, id), eq(menuItems.tenantId, tenantId)),
  });
  return row ?? null;
}

export async function insertMenuItem(data: InsertMenuItem): Promise<void> {
  await db.insert(menuItems).values({
    id: data.id,
    tenantId: data.tenantId,
    menuId: data.menuId,
    productId: data.productId,
    priceCents: data.priceCents,
    sortOrder: data.sortOrder ?? 0,
    isVisible: data.isVisible ?? true,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  });
}

export async function updateMenuItem(
  id: string,
  tenantId: string,
  patch: MenuItemPatch,
  updatedAt: string
): Promise<void> {
  const set: Record<string, unknown> = { updatedAt };
  if (patch.priceCents !== undefined) set.priceCents = patch.priceCents;
  if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder;
  if (patch.isVisible !== undefined) set.isVisible = patch.isVisible;
  await db
    .update(menuItems)
    .set(set)
    .where(and(eq(menuItems.id, id), eq(menuItems.tenantId, tenantId)));
}

export async function deleteMenuItem(id: string, tenantId: string): Promise<void> {
  await db
    .delete(menuItems)
    .where(and(eq(menuItems.id, id), eq(menuItems.tenantId, tenantId)));
}

/**
 * ME-A: aggiorna in blocco i prezzi di più voci dello stesso menù in un'unica
 * transazione (better-sqlite3 sync → tutto o niente). Ogni UPDATE è scoped a
 * (id, tenant_id, menu_id) per non toccare voci di altri menù/tenant anche se
 * un id estraneo si infila nel payload. Ritorna il numero di righe aggiornate.
 */
export async function bulkUpdatePrices(
  tenantId: string,
  menuId: string,
  updates: Array<{ id: string; priceCents: number }>,
  updatedAt: string
): Promise<number> {
  if (updates.length === 0) return 0;
  const { sqliteDb } = await import("@/db");
  const stmt = sqliteDb.prepare(
    `UPDATE menu_items SET price_cents = ?, updated_at = ?
     WHERE id = ? AND tenant_id = ? AND menu_id = ?`
  );
  return sqliteDb.transaction(() => {
    let n = 0;
    for (const u of updates) {
      const res = stmt.run(u.priceCents, updatedAt, u.id, tenantId, menuId);
      n += res.changes;
    }
    return n;
  })();
}

/**
 * ME-B: persiste l'ordine delle voci assegnando sort_order = indice nell'array.
 * Sync transaction; ogni UPDATE scoped a (id, tenant_id, menu_id). Ritorna il
 * numero di righe aggiornate (== orderedIds.length se tutti appartengono al menù).
 */
export async function reorderMenuItems(
  tenantId: string,
  menuId: string,
  orderedIds: string[],
  updatedAt: string
): Promise<number> {
  if (orderedIds.length === 0) return 0;
  const { sqliteDb } = await import("@/db");
  const stmt = sqliteDb.prepare(
    `UPDATE menu_items SET sort_order = ?, updated_at = ?
     WHERE id = ? AND tenant_id = ? AND menu_id = ?`
  );
  return sqliteDb.transaction(() => {
    let n = 0;
    for (let i = 0; i < orderedIds.length; i++) {
      const res = stmt.run(i, updatedAt, orderedIds[i], tenantId, menuId);
      n += res.changes;
    }
    return n;
  })();
}

/**
 * List voci del menù JOINate con stock per una zona specifica (composer ordini).
 * Ritorna SOLO le voci visibili (is_visible=1) + prodotto attivo, con la stock row
 * della zona (può essere zero o assente). Filtro available > 0 si fa lato chiamante
 * o nel route handler per coerenza con il pattern esistente di warehouse-stock.
 */
export async function listByMenuWithZoneStock(
  menuId: string,
  zoneId: string
): Promise<
  Array<
    MenuItemWithProduct & {
      quantity: number;
      qtyReserved: number;
      available: number;
    }
  >
> {
  // Eseguo la JOIN raw via sqliteDb per controllo SQL + LEFT JOIN su warehouse_stock
  // (un product_id può non avere ancora la riga stock per la zona scelta).
  const { sqliteDb } = await import("@/db");
  const rows = sqliteDb
    .prepare(
      `
      SELECT
        mi.id AS id,
        mi.tenant_id AS tenantId,
        mi.menu_id AS menuId,
        mi.product_id AS productId,
        mi.price_cents AS priceCents,
        mi.sort_order AS sortOrder,
        mi.is_visible AS isVisible,
        mi.created_at AS createdAt,
        mi.updated_at AS updatedAt,
        p.name AS productName,
        p.category AS productCategory,
        p.image_url AS productImageUrl,
        p.volume_label AS productVolumeLabel,
        p.active AS productActive,
        COALESCE(ws.quantity, 0) AS quantity,
        COALESCE(ws.qty_reserved, 0) AS qtyReserved
      FROM menu_items mi
      JOIN products p ON p.id = mi.product_id
      LEFT JOIN warehouse_stock ws ON ws.product_id = mi.product_id AND ws.zone_id = ?
      WHERE mi.menu_id = ?
        AND mi.is_visible = 1
        AND p.active = 1
      ORDER BY mi.sort_order ASC, p.name ASC
    `
    )
    .all(zoneId, menuId) as Array<{
      id: string;
      tenantId: string;
      menuId: string;
      productId: string;
      priceCents: number;
      sortOrder: number;
      isVisible: number;
      createdAt: string;
      updatedAt: string;
      productName: string;
      productCategory: string;
      productImageUrl: string | null;
      productVolumeLabel: string | null;
      productActive: number;
      quantity: number;
      qtyReserved: number;
    }>;
  return rows.map((r) => ({
    id: r.id,
    tenantId: r.tenantId,
    menuId: r.menuId,
    productId: r.productId,
    priceCents: r.priceCents,
    sortOrder: r.sortOrder,
    isVisible: Boolean(r.isVisible),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    productName: r.productName,
    productCategory: r.productCategory,
    productImageUrl: r.productImageUrl,
    productVolumeLabel: r.productVolumeLabel,
    productActive: Boolean(r.productActive),
    quantity: r.quantity,
    qtyReserved: r.qtyReserved,
    available: r.quantity - r.qtyReserved,
  }));
}

/** Lookup veloce productId → menu_item del menù attivo, usato dal composer/service ordini per snapshot prezzo. */
export async function getByMenuAndProduct(
  menuId: string,
  productId: string
): Promise<MenuItem | null> {
  const row = await db.query.menuItems.findFirst({
    where: and(eq(menuItems.menuId, menuId), eq(menuItems.productId, productId)),
  });
  return row ?? null;
}

/** Lista solo prodotti del catalogo NON già nel menù (per il picker "+ Aggiungi voce"). */
export async function listProductsNotInMenu(
  tenantId: string,
  menuId: string,
  activeOnly = true
): Promise<Product[]> {
  const { sqliteDb } = await import("@/db");
  const rows = sqliteDb
    .prepare(
      `
      SELECT * FROM products p
      WHERE p.tenant_id = ?
        ${activeOnly ? "AND p.active = 1" : ""}
        AND NOT EXISTS (SELECT 1 FROM menu_items mi WHERE mi.menu_id = ? AND mi.product_id = p.id)
      ORDER BY p.sort_order ASC, p.name ASC
    `
    )
    .all(tenantId, menuId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: r.id as string,
    tenantId: r.tenant_id as string,
    name: r.name as string,
    category: r.category as string,
    defaultPriceCents: r.default_price_cents as number,
    description: (r.description as string | null) ?? null,
    volumeLabel: (r.volume_label as string | null) ?? null,
    packSize: (r.pack_size as number | null) ?? null,
    notes: (r.notes as string | null) ?? null,
    imageUrl: (r.image_url as string | null) ?? null,
    active: Boolean(r.active),
    menuVisible: Boolean(r.menu_visible),
    sortOrder: r.sort_order as number,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  }));
}
