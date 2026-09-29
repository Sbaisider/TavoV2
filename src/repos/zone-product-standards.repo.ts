import "server-only";
/**
 * Standard per zona (TS-2.4 punto 1): quantità che ogni zona bar deve avere a
 * inizio serata. Soft delete con unique parziale su (zone_id, product_id)
 * WHERE deleted_at IS NULL; created_by/updated_by dal RequestContext (G-09).
 */
import { randomUUID } from "crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { zoneProductStandards, products } from "@/db/schema";
import type { ZoneProductStandard } from "@/db/schema";
import { getRequestContext } from "@/modules/core/tenancy/request-context";

export type StandardWithProduct = {
  id: string;
  zoneId: string;
  productId: string;
  standardQty: number;
  productName: string;
  productVolumeLabel: string | null;
  productPackSize: number | null;
  productActive: boolean;
};

/** Standard attivi di una zona, col prodotto joinato (nome, litraggio, pack). */
export async function listByZone(
  tenantId: string,
  zoneId: string
): Promise<StandardWithProduct[]> {
  const rows = await db
    .select({
      id: zoneProductStandards.id,
      zoneId: zoneProductStandards.zoneId,
      productId: zoneProductStandards.productId,
      standardQty: zoneProductStandards.standardQty,
      productName: products.name,
      productVolumeLabel: products.volumeLabel,
      productPackSize: products.packSize,
      productActive: products.active,
    })
    .from(zoneProductStandards)
    .innerJoin(products, eq(products.id, zoneProductStandards.productId))
    .where(
      and(
        eq(zoneProductStandards.tenantId, tenantId),
        eq(zoneProductStandards.zoneId, zoneId),
        isNull(zoneProductStandards.deletedAt)
      )
    )
    .orderBy(products.name);
  return rows;
}

/** Tutti gli standard attivi del tenant (per la generazione multi-zona delle distinte). */
export async function listByTenant(tenantId: string): Promise<ZoneProductStandard[]> {
  return db
    .select()
    .from(zoneProductStandards)
    .where(
      and(eq(zoneProductStandards.tenantId, tenantId), isNull(zoneProductStandards.deletedAt))
    );
}

/**
 * Upsert di uno standard: aggiorna la riga attiva se esiste, altrimenti la crea.
 * `standardQty === null` fa il soft delete della riga attiva (standard rimosso).
 */
export async function upsertStandard(args: {
  tenantId: string;
  zoneId: string;
  productId: string;
  standardQty: number | null;
}): Promise<void> {
  const now = new Date().toISOString();
  const userId = getRequestContext()?.userId ?? null;
  const activeWhere = and(
    eq(zoneProductStandards.tenantId, args.tenantId),
    eq(zoneProductStandards.zoneId, args.zoneId),
    eq(zoneProductStandards.productId, args.productId),
    isNull(zoneProductStandards.deletedAt)
  );

  const existing = await db
    .select({ id: zoneProductStandards.id })
    .from(zoneProductStandards)
    .where(activeWhere)
    .limit(1);

  if (args.standardQty === null) {
    if (existing.length > 0) {
      await db
        .update(zoneProductStandards)
        .set({ deletedAt: now, updatedAt: now, updatedBy: userId })
        .where(eq(zoneProductStandards.id, existing[0].id));
    }
    return;
  }

  if (existing.length > 0) {
    await db
      .update(zoneProductStandards)
      .set({ standardQty: args.standardQty, updatedAt: now, updatedBy: userId })
      .where(eq(zoneProductStandards.id, existing[0].id));
  } else {
    await db.insert(zoneProductStandards).values({
      id: randomUUID(),
      tenantId: args.tenantId,
      zoneId: args.zoneId,
      productId: args.productId,
      standardQty: args.standardQty,
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
      updatedBy: userId,
      deletedAt: null,
    });
  }
}
