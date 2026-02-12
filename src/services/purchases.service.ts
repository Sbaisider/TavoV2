// src/services/purchases.service.ts
/**
 * Documenti d'acquisto: createPurchaseDoc + lines, totali, genera stock_moves LOAD.
 */
import { db } from "@/lib/db";
import {
  purchaseDocs,
  purchaseLines,
  stockMoves,
  stockBalances,
  stockLocations,
} from "@/db/schema";
import { eq, and, sql, desc } from "drizzle-orm";
import { ensureCentralWarehouse } from "./locations.service";

export type PurchaseLineInput = {
  productId: string;
  qty: number;
  unitCostCents?: number;
  refundPct?: number;
  vatPct?: number | null;
};

export type CreatePurchaseDocInput = {
  supplierId: string;
  docType: "BOLLA" | "FATTURA";
  docNumber: string;
  docDate: string; // YYYY-MM-DD
  currency?: string;
  note?: string | null;
  lines: PurchaseLineInput[];
  locationId?: string | null; // default: Magazzino Centrale
  createStockMoves?: boolean; // default true
};

export type PurchaseDocResult = {
  id: string;
  totalCostCents: number;
  totalRefundCents: number;
  netCents: number;
  lineIds: string[];
  moveIds?: string[];
};

/**
 * Crea purchase_doc + purchase_lines. Opzionale: genera stock_moves LOAD (ensureCentralWarehouse).
 */
export async function createPurchaseDoc(
  tenantId: string,
  userId: string | null,
  input: CreatePurchaseDocInput
): Promise<PurchaseDocResult> {
  if (!input.lines.length) {
    throw { code: "VALIDATION_ERROR", message: "Almeno una riga richiesta" };
  }

  const toLocationId =
    input.locationId ?? (await ensureCentralWarehouse(tenantId));

  const docDate = new Date(input.docDate);
  if (isNaN(docDate.getTime())) {
    throw { code: "VALIDATION_ERROR", message: "Data documento non valida" };
  }

  const result = await db.transaction(async (tx) => {
    const [doc] = await tx
      .insert(purchaseDocs)
      .values({
        tenantId,
        supplierId: input.supplierId,
        docType: input.docType,
        docNumber: input.docNumber.trim(),
        docDate,
        currency: input.currency ?? "EUR",
        note: input.note ?? null,
        createdByUserId: userId,
      })
      .returning({ id: purchaseDocs.id });
    if (!doc) throw new Error("Creazione documento fallita");

    let totalCostCents = 0;
    let totalRefundCents = 0;
    const lineIds: string[] = [];

    for (const line of input.lines) {
      const cost = (line.unitCostCents ?? 0) * line.qty;
      const refundPct = Math.min(100, Math.max(0, line.refundPct ?? 0));
      const refund = Math.round((cost * refundPct) / 100);
      totalCostCents += cost;
      totalRefundCents += refund;

      const [pl] = await tx
        .insert(purchaseLines)
        .values({
          tenantId,
          purchaseDocId: doc.id,
          productId: line.productId,
          qty: line.qty,
          unitCostCents: line.unitCostCents ?? 0,
          refundPct,
          vatPct: line.vatPct ?? null,
        })
        .returning({ id: purchaseLines.id });
      if (pl) lineIds.push(pl.id);
    }

    const moveIds: string[] = [];
    const now = new Date();
    const note = `${input.docType} ${input.docNumber}`;

    if (input.createStockMoves !== false) {
      for (let i = 0; i < input.lines.length; i++) {
        const line = input.lines[i];
        const lineId = lineIds[i];
        if (!lineId) continue;
        const [move] = await tx
          .insert(stockMoves)
          .values({
            tenantId,
            productId: line.productId,
            fromLocationId: null,
            toLocationId,
            qty: String(line.qty),
            reason: "load",
            note,
            purchaseDocId: doc.id,
            purchaseLineId: lineId,
            occurredAt: docDate,
            createdByUserId: userId,
          })
          .returning({ id: stockMoves.id });
        if (move) moveIds.push(move.id);

        await tx
          .insert(stockBalances)
          .values({
            tenantId,
            productId: line.productId,
            locationId: toLocationId,
            qty: sql`COALESCE((SELECT qty FROM ${stockBalances} WHERE ${stockBalances.productId} = ${line.productId} AND ${stockBalances.locationId} = ${toLocationId} AND ${stockBalances.tenantId} = ${tenantId}), 0)::numeric + ${line.qty}::numeric`,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [stockBalances.productId, stockBalances.locationId],
            set: {
              qty: sql`${stockBalances.qty} + ${line.qty}::numeric`,
              updatedAt: now,
            },
          });
      }
    }

    return {
      id: doc.id,
      totalCostCents,
      totalRefundCents,
      netCents: totalCostCents - totalRefundCents,
      lineIds,
      moveIds,
    };
  });

  return result;
}

export async function listPurchaseDocs(
  tenantId: string,
  options?: { limit?: number }
): Promise<{ id: string; supplierId: string; docType: string; docNumber: string; docDate: Date }[]> {
  const limit = options?.limit ?? 50;
  const rows = await db
    .select({
      id: purchaseDocs.id,
      supplierId: purchaseDocs.supplierId,
      docType: purchaseDocs.docType,
      docNumber: purchaseDocs.docNumber,
      docDate: purchaseDocs.docDate,
    })
    .from(purchaseDocs)
    .where(eq(purchaseDocs.tenantId, tenantId))
    .orderBy(desc(purchaseDocs.docDate))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    supplierId: r.supplierId,
    docType: r.docType,
    docNumber: r.docNumber,
    docDate: r.docDate,
  }));
}

export async function getPurchaseDoc(
  tenantId: string,
  id: string
): Promise<{
  id: string;
  supplierId: string;
  docType: string;
  docNumber: string;
  docDate: Date;
  totalCostCents: number;
  totalRefundCents: number;
  lines: { productId: string; qty: number; unitCostCents: number; refundPct: number }[];
} | null> {
  const [doc] = await db
    .select()
    .from(purchaseDocs)
    .where(and(eq(purchaseDocs.tenantId, tenantId), eq(purchaseDocs.id, id)))
    .limit(1);
  if (!doc) return null;

  const lines = await db
    .select({
      productId: purchaseLines.productId,
      qty: purchaseLines.qty,
      unitCostCents: purchaseLines.unitCostCents,
      refundPct: purchaseLines.refundPct,
    })
    .from(purchaseLines)
    .where(
      and(
        eq(purchaseLines.tenantId, tenantId),
        eq(purchaseLines.purchaseDocId, id)
      )
    );

  let totalCostCents = 0;
  let totalRefundCents = 0;
  for (const l of lines) {
    totalCostCents += l.unitCostCents * l.qty;
    totalRefundCents += Math.round((l.unitCostCents * l.qty * l.refundPct) / 100);
  }

  return {
    id: doc.id,
    supplierId: doc.supplierId,
    docType: doc.docType,
    docNumber: doc.docNumber,
    docDate: doc.docDate,
    totalCostCents,
    totalRefundCents,
    lines: lines.map((l) => ({
      productId: l.productId,
      qty: l.qty,
      unitCostCents: l.unitCostCents,
      refundPct: l.refundPct,
    })),
  };
}

/**
 * Applica documento d'acquisto a stock: genera LOAD moves con occurred_at = doc_date, collegati purchase_doc_id e purchase_line_id.
 */
export async function applyPurchaseDocToStock(
  tenantId: string,
  docId: string,
  locationId: string,
  userId: string | null
): Promise<{ moveIds: string[] }> {
  const [doc] = await db
    .select({ id: purchaseDocs.id, docDate: purchaseDocs.docDate })
    .from(purchaseDocs)
    .where(and(eq(purchaseDocs.tenantId, tenantId), eq(purchaseDocs.id, docId)))
    .limit(1);
  if (!doc) throw { code: "NOT_FOUND", message: "Documento non trovato" };

  const [loc] = await db
    .select({ id: stockLocations.id })
    .from(stockLocations)
    .where(and(eq(stockLocations.tenantId, tenantId), eq(stockLocations.id, locationId)))
    .limit(1);
  if (!loc) throw { code: "NOT_FOUND", message: "Location non trovata" };

  const lineRows = await db
    .select({ id: purchaseLines.id, productId: purchaseLines.productId, qty: purchaseLines.qty })
    .from(purchaseLines)
    .where(and(eq(purchaseLines.tenantId, tenantId), eq(purchaseLines.purchaseDocId, docId)));
  if (lineRows.length === 0) throw { code: "VALIDATION_ERROR", message: "Documento senza righe" };

  const docDate = doc.docDate;
  const note = "Applica a stock";
  const moveIds: string[] = [];
  const now = new Date();

  await db.transaction(async (tx) => {
    for (const line of lineRows) {
      const qty = line.qty;
      const [move] = await tx
        .insert(stockMoves)
        .values({
          tenantId,
          productId: line.productId,
          fromLocationId: null,
          toLocationId: locationId,
          qty: String(qty),
          reason: "load",
          note,
          purchaseDocId: docId,
          purchaseLineId: line.id,
          occurredAt: docDate,
          createdByUserId: userId,
        })
        .returning({ id: stockMoves.id });
      if (move) moveIds.push(move.id);

      await tx
        .insert(stockBalances)
        .values({
          tenantId,
          productId: line.productId,
          locationId,
          qty: sql`COALESCE((SELECT qty FROM ${stockBalances} WHERE ${stockBalances.productId} = ${line.productId} AND ${stockBalances.locationId} = ${locationId} AND ${stockBalances.tenantId} = ${tenantId}), 0)::numeric + ${qty}::numeric`,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [stockBalances.productId, stockBalances.locationId],
          set: {
            qty: sql`${stockBalances.qty} + ${qty}::numeric`,
            updatedAt: now,
          },
        });
    }
  });

  return { moveIds };
}
