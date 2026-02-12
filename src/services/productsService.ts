/**
 * Products service: normalizeProductName, findOrCreateProductByName (race-safe), addAliases.
 */
import { normalizeProductName as normalizeFromLib } from "@/lib/productMatch";
import { findOrCreateByNormalizedName } from "@/services/products.repo";
import { addAlias } from "@/services/aliases.service";

export function normalizeProductName(s: string): string {
  return normalizeFromLib(s);
}

export async function findOrCreateProductByName(
  tenantId: string,
  createPayload: { name: string; unit: string; barcode?: string; brand?: string; volumeMl?: number }
): Promise<{ id: string; name: string; created: boolean }> {
  return findOrCreateByNormalizedName(tenantId, createPayload);
}

export async function addAliases(
  tenantId: string,
  productId: string,
  aliases: string[]
): Promise<{ created: number }> {
  let created = 0;
  for (const alias of aliases) {
    const trimmed = alias?.trim();
    if (!trimmed) continue;
    const { created: ok } = await addAlias(tenantId, productId, trimmed);
    if (ok) created++;
  }
  return { created };
}
