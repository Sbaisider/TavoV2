// src/services/aliases.service.ts
/**
 * Alias prodotti: addAlias, lookup per alias_normalized.
 */
import { db } from "@/lib/db";
import { productAliases, products } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { normalizeProductName } from "@/lib/productMatch";

/**
 * Aggiunge alias per prodotto. Idempotente: se (tenant_id, alias_normalized) esiste, no-op.
 */
export async function addAlias(
  tenantId: string,
  productId: string,
  aliasRaw: string
): Promise<{ id: string; created: boolean }> {
  const aliasNormalized = normalizeProductName(aliasRaw);
  if (!aliasNormalized) {
    return { id: "", created: false };
  }

  const existing = await db
    .select({ id: productAliases.id })
    .from(productAliases)
    .where(
      and(
        eq(productAliases.tenantId, tenantId),
        eq(productAliases.aliasNormalized, aliasNormalized)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    return { id: existing[0].id, created: false };
  }

  const [inserted] = await db
    .insert(productAliases)
    .values({
      tenantId,
      productId,
      aliasNormalized,
      aliasRaw: aliasRaw.trim(),
    })
    .returning({ id: productAliases.id })
    .onConflictDoNothing({
      target: [productAliases.tenantId, productAliases.aliasNormalized],
    });

  if (inserted) return { id: inserted.id, created: true };
  const again = await db
    .select({ id: productAliases.id })
    .from(productAliases)
    .where(
      and(
        eq(productAliases.tenantId, tenantId),
        eq(productAliases.aliasNormalized, aliasNormalized)
      )
    )
    .limit(1);
  return { id: again[0]?.id ?? "", created: false };
}

/**
 * Trova productId per alias normalizzato (alias o nome prodotto).
 */
export async function findProductIdByAlias(
  tenantId: string,
  aliasNormalized: string
): Promise<string | null> {
  const fromAlias = await db
    .select({ productId: productAliases.productId })
    .from(productAliases)
    .where(
      and(
        eq(productAliases.tenantId, tenantId),
        eq(productAliases.aliasNormalized, aliasNormalized)
      )
    )
    .limit(1);
  if (fromAlias.length > 0) return fromAlias[0].productId;

  const fromProduct = await db
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.tenantId, tenantId),
        eq(products.normalizedName, aliasNormalized),
        eq(products.active, true)
      )
    )
    .limit(1);
  if (fromProduct.length > 0) return fromProduct[0].id;
  return null;
}
