import "server-only";
import { db } from "@/db";
import { productVolumes, products } from "@/db/schema";
import { eq, and, asc, sql } from "drizzle-orm";
import type { ProductVolume } from "@/db/schema";

export type InsertProductVolume = Pick<
  ProductVolume,
  "id" | "tenantId" | "label" | "sortOrder" | "active" | "createdAt" | "updatedAt"
>;

export type ProductVolumePatch = Partial<
  Pick<ProductVolume, "label" | "sortOrder" | "active">
>;

export async function listByTenantId(
  tenantId: string,
  opts: { activeOnly?: boolean } = {}
): Promise<ProductVolume[]> {
  const where = opts.activeOnly
    ? and(eq(productVolumes.tenantId, tenantId), eq(productVolumes.active, true))
    : eq(productVolumes.tenantId, tenantId);
  // Ordine alfabetico per label (sort_order resta in DB, non più usato per UI).
  return db
    .select()
    .from(productVolumes)
    .where(where)
    .orderBy(asc(productVolumes.label));
}

export async function getByIdAndTenant(id: string, tenantId: string): Promise<ProductVolume | null> {
  const row = await db.query.productVolumes.findFirst({
    where: and(eq(productVolumes.id, id), eq(productVolumes.tenantId, tenantId)),
  });
  return row ?? null;
}

export async function findByLabelAndTenantId(
  tenantId: string,
  label: string,
  excludeId?: string
): Promise<{ id: string } | null> {
  const row = await db.query.productVolumes.findFirst({
    where: and(
      eq(productVolumes.tenantId, tenantId),
      sql`lower(${productVolumes.label}) = lower(${label})`
    ),
    columns: { id: true },
  });
  if (!row) return null;
  if (excludeId && row.id === excludeId) return null;
  return row;
}

export async function insertVolume(data: InsertProductVolume): Promise<void> {
  await db.insert(productVolumes).values(data);
}

export async function updateVolume(
  id: string,
  tenantId: string,
  patch: ProductVolumePatch,
  updatedAt: string
): Promise<void> {
  const set: Record<string, unknown> = { updatedAt };
  if (patch.label !== undefined) set.label = patch.label;
  if (patch.sortOrder !== undefined) set.sortOrder = patch.sortOrder;
  if (patch.active !== undefined) set.active = patch.active;
  await db
    .update(productVolumes)
    .set(set)
    .where(and(eq(productVolumes.id, id), eq(productVolumes.tenantId, tenantId)));
}

export async function deleteVolume(id: string, tenantId: string): Promise<void> {
  await db
    .delete(productVolumes)
    .where(and(eq(productVolumes.id, id), eq(productVolumes.tenantId, tenantId)));
}

/** Conta prodotti che usano questo litraggio per label. */
export async function countProductsUsingVolumeLabel(tenantId: string, label: string): Promise<number> {
  const rows = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.tenantId, tenantId), eq(products.volumeLabel, label)));
  return rows.length;
}
