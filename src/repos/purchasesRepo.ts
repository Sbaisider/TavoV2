/**
 * Repo documenti d'acquisto: createPurchaseDocWithLines, listPurchaseDocs, getPurchaseDoc (con righe e fornitore).
 */
import { db } from "@/lib/db";
import {
  purchaseDocs,
  purchaseLines,
  suppliers,
} from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";

export type PurchaseLineInput = {
  productId: string;
  qty: number;
  unitCostCents?: number;
  refundPct?: number;
  vatPct?: number | null;
  note?: string | null;
};

export type CreatePurchaseDocPayload = {
  tenantId: string;
  supplierId: string;
  docType: "BOLLA" | "FATTURA";
  docNumber: string;
  docDate: Date;
  currency?: string;
  note?: string | null;
  createdByUserId?: string | null;
  lines: PurchaseLineInput[];
};

export type PurchaseDocWithLines = {
  id: string;
  supplierId: string;
  supplierName: string;
  docType: string;
  docNumber: string;
  docDate: Date;
  totalCostCents: number;
  totalRefundCents: number;
  lines: { productId: string; qty: number; unitCostCents: number; refundPct: number; note?: string | null }[];
};

export async function createPurchaseDocWithLines(
  payload: CreatePurchaseDocPayload
): Promise<{ id: string; lineIds: string[] }> {
  const tenantId = payload.tenantId;
  const docDate = payload.docDate;

  const result = await db.transaction(async (tx) => {
    const [doc] = await tx
      .insert(purchaseDocs)
      .values({
        tenantId,
        supplierId: payload.supplierId,
        docType: payload.docType,
        docNumber: payload.docNumber.trim(),
        docDate,
        currency: payload.currency ?? "EUR",
        note: payload.note ?? null,
        createdByUserId: payload.createdByUserId ?? null,
      })
      .returning({ id: purchaseDocs.id });
    if (!doc) throw new Error("Creazione documento fallita");

    const lineIds: string[] = [];
    for (const line of payload.lines) {
      const refundPct = Math.min(100, Math.max(0, line.refundPct ?? 0));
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
          note: line.note ?? null,
        })
        .returning({ id: purchaseLines.id });
      if (pl) lineIds.push(pl.id);
    }
    return { id: doc.id, lineIds };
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
  docId: string
): Promise<PurchaseDocWithLines | null> {
  const [doc] = await db
    .select({
      id: purchaseDocs.id,
      supplierId: purchaseDocs.supplierId,
      docType: purchaseDocs.docType,
      docNumber: purchaseDocs.docNumber,
      docDate: purchaseDocs.docDate,
    })
    .from(purchaseDocs)
    .where(and(eq(purchaseDocs.tenantId, tenantId), eq(purchaseDocs.id, docId)))
    .limit(1);
  if (!doc) return null;

  const [supplier] = await db
    .select({ name: suppliers.name })
    .from(suppliers)
    .where(and(eq(suppliers.tenantId, tenantId), eq(suppliers.id, doc.supplierId)))
    .limit(1);

  const lineRows = await db
    .select({
      productId: purchaseLines.productId,
      qty: purchaseLines.qty,
      unitCostCents: purchaseLines.unitCostCents,
      refundPct: purchaseLines.refundPct,
      note: purchaseLines.note,
    })
    .from(purchaseLines)
    .where(and(eq(purchaseLines.tenantId, tenantId), eq(purchaseLines.purchaseDocId, docId)));

  let totalCostCents = 0;
  let totalRefundCents = 0;
  for (const l of lineRows) {
    totalCostCents += l.unitCostCents * l.qty;
    totalRefundCents += Math.round((l.unitCostCents * l.qty * l.refundPct) / 100);
  }

  return {
    id: doc.id,
    supplierId: doc.supplierId,
    supplierName: supplier?.name ?? "",
    docType: doc.docType,
    docNumber: doc.docNumber,
    docDate: doc.docDate,
    totalCostCents,
    totalRefundCents,
    lines: lineRows.map((l) => ({
      productId: l.productId,
      qty: l.qty,
      unitCostCents: l.unitCostCents,
      refundPct: l.refundPct,
      note: l.note ?? undefined,
    })),
  };
}
