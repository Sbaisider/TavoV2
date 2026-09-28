import "server-only";
import { db } from "@/db";
import { products } from "@/db/schema";
import { eq, and, asc, sql } from "drizzle-orm";
import type { Product } from "@/db/schema";

export type InsertProduct = Pick<
  Product,
  "id" | "tenantId" | "name" | "category" | "defaultPriceCents" | "sortOrder" | "createdAt" | "updatedAt"
> & {
  description?: string | null;
  volumeLabel?: string | null;
  notes?: string | null;
  imageUrl?: string | null;
  packSize?: number | null;
};

export type ProductPatch = Partial<
  Pick<Product, "name" | "category" | "defaultPriceCents" | "sortOrder" | "description" | "volumeLabel" | "notes" | "imageUrl" | "packSize" | "menuVisible">
>;

/** List prodotti del tenant. Ordinati per sortOrder ASC, poi name ASC. */
export async function listByTenantId(
  tenantId: string,
  opts: { activeOnly?: boolean; menuVisibleOnly?: boolean } = {}
): Promise<Product[]> {
  const conditions = [eq(products.tenantId, tenantId)];
  if (opts.activeOnly) conditions.push(eq(products.active, true));
  if (opts.menuVisibleOnly) conditions.push(eq(products.menuVisible, true));
  return db
    .select()
    .from(products)
    .where(and(...conditions))
    .orderBy(asc(products.sortOrder), asc(products.name));
}

/** Get prodotto per id, scoped al tenant per safety. Ritorna null se non trovato o cross-tenant. */
export async function getByIdAndTenant(id: string, tenantId: string): Promise<Product | null> {
  const row = await db.query.products.findFirst({
    where: and(eq(products.id, id), eq(products.tenantId, tenantId)),
  });
  return row ?? null;
}

/** Trova prodotto attivo per (tenantId, name) per duplicate check pre-create/update. */
export async function findActiveByNameAndTenantId(
  tenantId: string,
  name: string,
  excludeId?: string
): Promise<{ id: string } | null> {
  // Confronto case-insensitive sul nome trim. Drizzle: lower(...) via sql template.
  const row = await db.query.products.findFirst({
    where: and(
      eq(products.tenantId, tenantId),
      eq(products.active, true),
      sql`lower(${products.name}) = lower(${name})`
    ),
    columns: { id: true },
  });
  if (!row) return null;
  if (excludeId && row.id === excludeId) return null;
  return row;
}

export async function insertProduct(data: InsertProduct & { active?: boolean }): Promise<void> {
  await db.insert(products).values({
    id: data.id,
    tenantId: data.tenantId,
    name: data.name,
    category: data.category,
    defaultPriceCents: data.defaultPriceCents,
    description: data.description ?? null,
    volumeLabel: data.volumeLabel ?? null,
    packSize: data.packSize ?? null,
    notes: data.notes ?? null,
    imageUrl: data.imageUrl ?? null,
    active: data.active ?? true,
    sortOrder: data.sortOrder,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  });
}

export async function updateProduct(
  id: string,
  tenantId: string,
  patch: ProductPatch,
  updatedAt: string
): Promise<void> {
  const set: Record<string, unknown> = { updatedAt };
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.category !== undefined) set.category = patch.category;
  if (patch.defaultPriceCents !== undefined) set.defaultPriceCents = patch.defaultPriceCents;
  if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder;
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.volumeLabel !== undefined) set.volumeLabel = patch.volumeLabel;
  if (patch.packSize !== undefined) set.packSize = patch.packSize;
  if (patch.notes !== undefined) set.notes = patch.notes;
  if (patch.imageUrl !== undefined) set.imageUrl = patch.imageUrl;
  if (patch.menuVisible !== undefined) set.menuVisible = patch.menuVisible;
  await db
    .update(products)
    .set(set)
    .where(and(eq(products.id, id), eq(products.tenantId, tenantId)));
}

export async function setActive(id: string, tenantId: string, active: boolean, updatedAt: string): Promise<void> {
  await db
    .update(products)
    .set({ active, updatedAt })
    .where(and(eq(products.id, id), eq(products.tenantId, tenantId)));
}

/** Toggle visibilità menù (Ondata 2B). Atomico, single column update. */
export async function setMenuVisible(
  id: string,
  tenantId: string,
  menuVisible: boolean,
  updatedAt: string
): Promise<void> {
  await db
    .update(products)
    .set({ menuVisible, updatedAt })
    .where(and(eq(products.id, id), eq(products.tenantId, tenantId)));
}

/**
 * Hard delete del prodotto. Cascade su `warehouse_stock` (riga inventario sparisce).
 * RESTRICT su `event_order_items` e `stock_load_items`: il DB rifiuta se ci sono righe
 * collegate. Il service controlla in anticipo per dare messaggio user-friendly.
 */
export async function deleteProduct(id: string, tenantId: string): Promise<void> {
  await db
    .delete(products)
    .where(and(eq(products.id, id), eq(products.tenantId, tenantId)));
}

export async function setImageUrl(
  id: string,
  tenantId: string,
  imageUrl: string | null,
  updatedAt: string
): Promise<void> {
  await db
    .update(products)
    .set({ imageUrl, updatedAt })
    .where(and(eq(products.id, id), eq(products.tenantId, tenantId)));
}
