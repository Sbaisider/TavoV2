// src/services/locations.service.ts
/**
 * Locations: magazzini e bar. ensureCentralWarehouse(tenant) idempotente.
 * Usa nome canonico "Magazzino Centrale"; opzionale is_default (migrazione 0008).
 */
import { db } from "@/lib/db";
import { stockLocations } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

const CENTRAL_WAREHOUSE_NAME = "Magazzino Centrale";

/**
 * Ritorna il magazzino centrale del tenant, creandolo se manca.
 * Cerca per nome canonico "Magazzino Centrale"; se colonna is_default esiste, preferisce is_default=true.
 */
export async function ensureCentralWarehouse(tenantId: string): Promise<string> {
  // Cerca per nome canonico (funziona con o senza colonna is_default)
  const byName = await db
    .select({ id: stockLocations.id })
    .from(stockLocations)
    .where(
      and(
        eq(stockLocations.tenantId, tenantId),
        eq(stockLocations.type, "warehouse"),
        eq(stockLocations.name, CENTRAL_WAREHOUSE_NAME)
      )
    )
    .limit(1);

  if (byName.length > 0) {
    const id = byName[0].id;
    try {
      await db.update(stockLocations).set({ isDefault: true }).where(eq(stockLocations.id, id));
      await db
        .update(stockLocations)
        .set({ isDefault: false })
        .where(
          and(
            eq(stockLocations.tenantId, tenantId),
            eq(stockLocations.type, "warehouse"),
            sql`${stockLocations.id} <> ${id}`
          )
        );
    } catch {
      // colonna is_default non presente (pre-migrazione)
    }
    return id;
  }

  // Crea Magazzino Centrale (insert senza is_default per compatibilità pre-migrazione)
  try {
    const [inserted] = await db
      .insert(stockLocations)
      .values({
        tenantId,
        name: CENTRAL_WAREHOUSE_NAME,
        type: "warehouse",
        isDefault: true,
        active: true,
      })
      .returning({ id: stockLocations.id });
    if (inserted) return inserted.id;
  } catch {
    // colonna is_default non presente: insert solo colonne base
    const res = await db.execute(
      sql`
        INSERT INTO stock_locations (tenant_id, name, type, active)
        VALUES (${tenantId}, ${CENTRAL_WAREHOUSE_NAME}, 'warehouse', true)
        RETURNING id
      `
    );
    const rows = Array.isArray(res) ? res : (res as { rows?: { id: string }[] })?.rows ?? [];
    if (rows.length > 0 && rows[0]?.id) return (rows[0] as { id: string }).id;
  }

  throw new Error("Impossibile creare Magazzino Centrale");
}
