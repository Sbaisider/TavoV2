// src/services/products.repo.ts
/**
 * Repo prodotti: findOrCreateByNormalizedName con gestione race unique.
 */
import { db } from "@/lib/db";
import { products } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { normalizeProductName } from "@/lib/productMatch";

export type ProductCreate = {
  name: string;
  unit: string;
  normalizedName?: string | null;
  sku?: string | null;
  category?: string | null;
  barcode?: string | null;
  volumeMl?: number | null;
  brand?: string | null;
};

/**
 * Trova prodotto per nome normalizzato o crea. Gestisce unique violation (race).
 */
export async function findOrCreateByNormalizedName(
  tenantId: string,
  input: ProductCreate
): Promise<{ id: string; name: string; created: boolean }> {
  const normalized = input.normalizedName ?? normalizeProductName(input.name);
  const name = input.name.trim();

  const existing = await db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(
      and(
        eq(products.tenantId, tenantId),
        eq(products.normalizedName, normalized)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    return { id: existing[0].id, name: existing[0].name, created: false };
  }

  try {
    const [inserted] = await db
      .insert(products)
      .values({
        tenantId,
        name,
        normalizedName: normalized || null,
        unit: input.unit,
        sku: input.sku ?? null,
        category: input.category ?? null,
        barcode: input.barcode ?? null,
        volumeMl: input.volumeMl ?? null,
        brand: input.brand ?? null,
        active: true,
      })
      .returning({ id: products.id, name: products.name });
    if (inserted) return { id: inserted.id, name: inserted.name, created: true };
  } catch (err: unknown) {
    const pg = err as { code?: string };
    if (pg?.code === "23505") {
      const again = await db
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(and(eq(products.tenantId, tenantId), eq(products.normalizedName, normalized)))
        .limit(1);
      if (again.length > 0) {
        return { id: again[0].id, name: again[0].name, created: false };
      }
    }
    throw err;
  }

  const fallback = await db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(and(eq(products.tenantId, tenantId)));
  const found = fallback.find((p) => normalizeProductName(p.name) === normalized);
  if (found) return { id: found.id, name: found.name, created: false };
  throw new Error("Impossibile creare prodotto");
}
