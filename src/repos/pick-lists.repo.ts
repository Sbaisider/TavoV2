import "server-only";
/**
 * Distinte di prelievo (TS-2.4 punto 2): letture drizzle per liste e dettaglio.
 * Le mutazioni (generazione, spunta) vivono in pick-lists.service.ts dentro
 * transazioni sync better-sqlite3, come per i carichi bolla.
 */
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { pickLists, pickListItems, products, warehouseZones } from "@/db/schema";
import type { PickList, PickListItem } from "@/db/schema";

export type PickListRow = PickList & {
  zoneName: string;
  totalItems: number;
  doneItems: number;
};

export type PickListItemRow = PickListItem & {
  productName: string;
  productVolumeLabel: string | null;
  productPackSize: number | null;
};

/** Distinte del tenant (più recenti prima), con nome zona e avanzamento righe. */
export async function listByTenantId(
  tenantId: string,
  opts: { status?: PickList["status"] } = {}
): Promise<PickListRow[]> {
  const where = opts.status
    ? and(
        eq(pickLists.tenantId, tenantId),
        eq(pickLists.status, opts.status),
        isNull(pickLists.deletedAt)
      )
    : and(eq(pickLists.tenantId, tenantId), isNull(pickLists.deletedAt));

  const lists = await db
    .select({
      list: pickLists,
      zoneName: warehouseZones.name,
    })
    .from(pickLists)
    .innerJoin(warehouseZones, eq(warehouseZones.id, pickLists.zoneId))
    .where(where)
    .orderBy(desc(pickLists.createdAt))
    .limit(200);

  if (lists.length === 0) return [];

  const items = await db
    .select({
      pickListId: pickListItems.pickListId,
      status: pickListItems.status,
    })
    .from(pickListItems)
    .where(and(eq(pickListItems.tenantId, tenantId), isNull(pickListItems.deletedAt)));

  const totals = new Map<string, { total: number; done: number }>();
  for (const it of items) {
    const t = totals.get(it.pickListId) ?? { total: 0, done: 0 };
    t.total += 1;
    if (it.status !== "pending") t.done += 1;
    totals.set(it.pickListId, t);
  }

  return lists.map((r) => ({
    ...r.list,
    zoneName: r.zoneName,
    totalItems: totals.get(r.list.id)?.total ?? 0,
    doneItems: totals.get(r.list.id)?.done ?? 0,
  }));
}

export async function getByIdAndTenant(id: string, tenantId: string): Promise<PickList | null> {
  const rows = await db
    .select()
    .from(pickLists)
    .where(and(eq(pickLists.id, id), eq(pickLists.tenantId, tenantId), isNull(pickLists.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

/** Righe di una distinta col prodotto joinato, ordinate per nome prodotto. */
export async function listItemsByListId(
  tenantId: string,
  pickListId: string
): Promise<PickListItemRow[]> {
  const rows = await db
    .select({
      item: pickListItems,
      productName: products.name,
      productVolumeLabel: products.volumeLabel,
      productPackSize: products.packSize,
    })
    .from(pickListItems)
    .innerJoin(products, eq(products.id, pickListItems.productId))
    .where(
      and(
        eq(pickListItems.tenantId, tenantId),
        eq(pickListItems.pickListId, pickListId),
        isNull(pickListItems.deletedAt)
      )
    )
    .orderBy(products.name);
  return rows.map((r) => ({
    ...r.item,
    productName: r.productName,
    productVolumeLabel: r.productVolumeLabel,
    productPackSize: r.productPackSize,
  }));
}
