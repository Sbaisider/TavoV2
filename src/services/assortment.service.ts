// src/services/assortment.service.ts
/**
 * Assortimento prodotti per bar (bar_product_assortment).
 * Multi-tenant: valida sempre appartenenza bar e prodotti al tenant.
 * Se la tabella bar_product_assortment non esiste (migrazione 0007 non applicata),
 * getAssortment ritorna [] e setAssortment lancia un errore esplicito.
 */
import { db } from "@/lib/db";
import { barProductAssortment, stockLocations, products } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";

function isTableMissingError(e: unknown): boolean {
  const cause = (e as { cause?: { code?: string; message?: string } })?.cause;
  return cause?.code === "42P01" || (cause?.message ?? "").includes("bar_product_assortment");
}

export async function getAssortment(tenantId: string, barId: string): Promise<string[]> {
  const [bar] = await db
    .select({ id: stockLocations.id })
    .from(stockLocations)
    .where(
      and(
        eq(stockLocations.tenantId, tenantId),
        eq(stockLocations.id, barId),
        eq(stockLocations.type, "bar")
      )
    )
    .limit(1);

  if (!bar) return [];

  try {
    const rows = await db
      .select({ productId: barProductAssortment.productId })
      .from(barProductAssortment)
      .where(
        and(
          eq(barProductAssortment.tenantId, tenantId),
          eq(barProductAssortment.barLocationId, barId)
        )
      );

    return rows.map((r) => r.productId);
  } catch (e) {
    if (isTableMissingError(e)) return [];
    throw e;
  }
}

/**
 * Imposta assortimento completo (idempotente: delete + insert).
 * Valida che bar e tutti i productIds appartengano al tenant.
 */
export async function setAssortment(
  tenantId: string,
  barId: string,
  productIds: string[]
): Promise<void> {
  const [bar] = await db
    .select({ id: stockLocations.id })
    .from(stockLocations)
    .where(
      and(
        eq(stockLocations.tenantId, tenantId),
        eq(stockLocations.id, barId),
        eq(stockLocations.type, "bar")
      )
    )
    .limit(1);

  if (!bar) throw { code: "NOT_FOUND", message: "Bar non trovato" };

  const uniqueIds = [...new Set(productIds)].filter(Boolean);
  if (uniqueIds.length > 0) {
    const productsRows = await db
      .select({ id: products.id })
      .from(products)
      .where(
        and(
          eq(products.tenantId, tenantId),
          inArray(products.id, uniqueIds)
        )
      );
    const validIds = new Set(productsRows.map((p) => p.id));
    const invalid = uniqueIds.filter((id) => !validIds.has(id));
    if (invalid.length > 0) {
      throw { code: "VALIDATION_ERROR", message: "Alcuni productId non appartengono al tenant", details: invalid };
    }
  }

  try {
    await db.transaction(async (tx) => {
      await tx
        .delete(barProductAssortment)
        .where(
          and(
            eq(barProductAssortment.tenantId, tenantId),
            eq(barProductAssortment.barLocationId, barId)
          )
        );

      if (uniqueIds.length > 0) {
        await tx.insert(barProductAssortment).values(
          uniqueIds.map((productId) => ({
            tenantId,
            barLocationId: barId,
            productId,
          }))
        );
      }
    });
  } catch (e) {
    if (isTableMissingError(e)) {
      throw {
        code: "MIGRATION_REQUIRED",
        message: "Tabella assortimento non presente. Esegui: pnpm db:migrate",
      };
    }
    throw e;
  }
}

/**
 * Ritorna true se il bar appartiene al tenant (per validazione API).
 */
export async function barBelongsToTenant(tenantId: string, barId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: stockLocations.id })
    .from(stockLocations)
    .where(
      and(
        eq(stockLocations.tenantId, tenantId),
        eq(stockLocations.id, barId),
        eq(stockLocations.type, "bar")
      )
    )
    .limit(1);
  return !!row;
}
