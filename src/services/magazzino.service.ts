// src/services/magazzino.service.ts
/**
 * Seed catalog magazzino: prodotti base bottiglie.
 * Idempotente: usa normalizedName per evitare duplicati (confronto in memoria).
 */
import { db } from "@/lib/db";
import { products } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { normalizeProductName } from "@/lib/productMatch";

const STARTER_CATALOG: { name: string; unit: "bottle" | "pcs" | "kg" }[] = [
  { name: "Vodka", unit: "bottle" },
  { name: "Gin", unit: "bottle" },
  { name: "Rum", unit: "bottle" },
  { name: "Whisky", unit: "bottle" },
  { name: "Soft drink", unit: "bottle" },
  { name: "Acqua", unit: "bottle" },
];

export async function seedStarterCatalog(tenantId: string): Promise<{ created: number; skipped: number }> {
  const existing = await db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(eq(products.tenantId, tenantId));

  const existingNormalized = new Set(existing.map((p) => normalizeProductName(p.name)));
  let created = 0;
  let skipped = 0;

  for (const item of STARTER_CATALOG) {
    const n = normalizeProductName(item.name);
    if (existingNormalized.has(n)) {
      skipped++;
      continue;
    }
    await db.insert(products).values({
      tenantId,
      name: item.name,
      unit: item.unit,
      active: true,
    });
    existingNormalized.add(n);
    created++;
  }

  return { created, skipped };
}
