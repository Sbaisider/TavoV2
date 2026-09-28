import "server-only";
import { db } from "@/db";
import { productCategories, products } from "@/db/schema";
import { eq, and, asc, sql } from "drizzle-orm";
import type { ProductCategoryRow } from "@/db/schema";

export type InsertProductCategory = Pick<
  ProductCategoryRow,
  "id" | "tenantId" | "name" | "sortOrder" | "active" | "createdAt" | "updatedAt"
>;

export type ProductCategoryPatch = Partial<
  Pick<ProductCategoryRow, "name" | "sortOrder" | "active">
>;

export async function listByTenantId(
  tenantId: string,
  opts: { activeOnly?: boolean } = {}
): Promise<ProductCategoryRow[]> {
  const where = opts.activeOnly
    ? and(eq(productCategories.tenantId, tenantId), eq(productCategories.active, true))
    : eq(productCategories.tenantId, tenantId);
  // Ordine alfabetico per nome (sort_order resta in DB ma non più usato per ordinare UI).
  return db
    .select()
    .from(productCategories)
    .where(where)
    .orderBy(asc(productCategories.name));
}

export async function getByIdAndTenant(id: string, tenantId: string): Promise<ProductCategoryRow | null> {
  const row = await db.query.productCategories.findFirst({
    where: and(eq(productCategories.id, id), eq(productCategories.tenantId, tenantId)),
  });
  return row ?? null;
}

export async function findByNameAndTenantId(
  tenantId: string,
  name: string,
  excludeId?: string
): Promise<{ id: string } | null> {
  const row = await db.query.productCategories.findFirst({
    where: and(
      eq(productCategories.tenantId, tenantId),
      sql`lower(${productCategories.name}) = lower(${name})`
    ),
    columns: { id: true },
  });
  if (!row) return null;
  if (excludeId && row.id === excludeId) return null;
  return row;
}

export async function insertCategory(data: InsertProductCategory): Promise<void> {
  await db.insert(productCategories).values(data);
}

export async function updateCategory(
  id: string,
  tenantId: string,
  patch: ProductCategoryPatch,
  updatedAt: string
): Promise<void> {
  const set: Record<string, unknown> = { updatedAt };
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder;
  if (patch.active !== undefined) set.active = patch.active;
  await db
    .update(productCategories)
    .set(set)
    .where(and(eq(productCategories.id, id), eq(productCategories.tenantId, tenantId)));
}

export async function deleteCategory(id: string, tenantId: string): Promise<void> {
  await db
    .delete(productCategories)
    .where(and(eq(productCategories.id, id), eq(productCategories.tenantId, tenantId)));
}

/** Conta prodotti (attivi + archiviati) che usano questa categoria per nome. */
export async function countProductsUsingCategoryName(tenantId: string, name: string): Promise<number> {
  const rows = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.tenantId, tenantId), eq(products.category, name)));
  return rows.length;
}

/** Aggrega: per ogni categoria del tenant, quanti prodotti la usano (attivi + archiviati). */
export async function countProductsByCategoryForTenant(tenantId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({
      category: products.category,
      total: sql<number>`COUNT(*)`,
    })
    .from(products)
    .where(eq(products.tenantId, tenantId))
    .groupBy(products.category);
  const map = new Map<string, number>();
  for (const r of rows) {
    map.set(r.category, Number(r.total) || 0);
  }
  return map;
}
