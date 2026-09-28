import "server-only";
import { db } from "@/db";
import { stockLoads, stockLoadItems, users } from "@/db/schema";
import { eq, and, desc, asc, inArray } from "drizzle-orm";
import type { StockLoad, StockLoadItem } from "@/db/schema";

export type InsertStockLoad = Pick<
  StockLoad,
  "id" | "tenantId" | "createdByUserId" | "supplierName" | "documentRef" | "notes" | "totalItems" | "totalQuantity" | "createdAt"
>;

export type InsertStockLoadItem = Pick<
  StockLoadItem,
  "id" | "loadId" | "productId" | "productNameSnapshot" | "quantity" | "createdAt"
>;

/** Forma compatta riga del carico per la UI lista (solo nome + quantità). */
export type LoadItemLite = { name: string; quantity: number };

export type LoadListRow = StockLoad & {
  creatorDisplayName: string;
  items: LoadItemLite[];
};

/**
 * Lista carichi del tenant, ordinati per data discendente, ARRICCHITI con le righe
 * (nome prodotto + quantità) per la UI. Implementato con 2 query (lista testate + lista
 * righe filtrate sugli id) e aggregazione lato JS — più semplice e tipo-friendly di una
 * sola query con GROUP_CONCAT, performance comunque adeguata per la scala realistica.
 */
export async function listByTenantId(
  tenantId: string,
  opts: { limit?: number } = {}
): Promise<LoadListRow[]> {
  const headerRows = await db
    .select({
      id: stockLoads.id,
      tenantId: stockLoads.tenantId,
      createdByUserId: stockLoads.createdByUserId,
      supplierName: stockLoads.supplierName,
      documentRef: stockLoads.documentRef,
      notes: stockLoads.notes,
      totalItems: stockLoads.totalItems,
      totalQuantity: stockLoads.totalQuantity,
      aiRequestId: stockLoads.aiRequestId,
      createdAt: stockLoads.createdAt,
      creatorDisplayName: users.displayName,
    })
    .from(stockLoads)
    .innerJoin(users, eq(stockLoads.createdByUserId, users.id))
    .where(eq(stockLoads.tenantId, tenantId))
    .orderBy(desc(stockLoads.createdAt));

  const headers = opts.limit ? headerRows.slice(0, opts.limit) : headerRows;
  if (headers.length === 0) return [];

  const ids = headers.map((h) => h.id);
  const itemRows = await db
    .select({
      loadId: stockLoadItems.loadId,
      name: stockLoadItems.productNameSnapshot,
      quantity: stockLoadItems.quantity,
      createdAt: stockLoadItems.createdAt,
    })
    .from(stockLoadItems)
    .where(inArray(stockLoadItems.loadId, ids))
    .orderBy(asc(stockLoadItems.createdAt));

  const byLoad = new Map<string, LoadItemLite[]>();
  for (const r of itemRows) {
    const arr = byLoad.get(r.loadId) ?? [];
    arr.push({ name: r.name, quantity: r.quantity });
    byLoad.set(r.loadId, arr);
  }

  return headers.map((h) => ({ ...h, items: byLoad.get(h.id) ?? [] }));
}

export async function getByIdAndTenant(id: string, tenantId: string): Promise<StockLoad | null> {
  const row = await db.query.stockLoads.findFirst({
    where: and(eq(stockLoads.id, id), eq(stockLoads.tenantId, tenantId)),
  });
  return row ?? null;
}

export async function listItemsByLoadId(loadId: string): Promise<StockLoadItem[]> {
  return db.select().from(stockLoadItems).where(eq(stockLoadItems.loadId, loadId)).orderBy(asc(stockLoadItems.createdAt));
}

export async function insertLoad(data: InsertStockLoad): Promise<void> {
  await db.insert(stockLoads).values(data);
}

export async function insertLoadItem(data: InsertStockLoadItem): Promise<void> {
  await db.insert(stockLoadItems).values(data);
}

export type StockLoadMetadataPatch = Partial<
  Pick<StockLoad, "supplierName" | "documentRef" | "notes">
>;

/** Aggiorna SOLO i metadati (testata) di un carico. Le righe sono immutabili dopo creazione. */
export async function updateLoadMetadata(
  id: string,
  tenantId: string,
  patch: StockLoadMetadataPatch
): Promise<void> {
  const set: Record<string, unknown> = {};
  if (patch.supplierName !== undefined) set.supplierName = patch.supplierName;
  if (patch.documentRef !== undefined) set.documentRef = patch.documentRef;
  if (patch.notes !== undefined) set.notes = patch.notes;
  if (Object.keys(set).length === 0) return;
  await db
    .update(stockLoads)
    .set(set)
    .where(and(eq(stockLoads.id, id), eq(stockLoads.tenantId, tenantId)));
}
