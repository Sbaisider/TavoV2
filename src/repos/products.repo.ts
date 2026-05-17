import { db } from "@/db";
import { products } from "@/db/schema";
import { eq, and, asc, sql } from "drizzle-orm";
import type { Product } from "@/db/schema";

export type InsertProduct = Pick<
  Product,
  "id" | "tenantId" | "name" | "category" | "defaultPriceCents" | "sortOrder" | "createdAt" | "updatedAt"
>;

export type ProductPatch = Partial<Pick<Product, "name" | "category" | "defaultPriceCents" | "sortOrder">>;

/** List prodotti del tenant. Ordinati per sortOrder ASC, poi name ASC. */
export async function listByTenantId(
  tenantId: string,
  opts: { activeOnly?: boolean } = {}
): Promise<Product[]> {
  const where = opts.activeOnly
    ? and(eq(products.tenantId, tenantId), eq(products.active, true))
    : eq(products.tenantId, tenantId);
  return db
    .select()
    .from(products)
    .where(where)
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
