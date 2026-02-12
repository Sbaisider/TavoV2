// src/services/analytics.service.ts
/**
 * Analytics magazzino: spesa, rimborso, top prodotti, per stagione.
 */
import { db } from "@/lib/db";
import {
  purchaseDocs,
  purchaseLines,
  products,
  seasons,
  stockMoves,
} from "@/db/schema";
import { eq, and, gte, lte, inArray, desc, isNull } from "drizzle-orm";

export type SpendSummary = {
  spendTotalCents: number;
  refundTotalCents: number;
  netTotalCents: number;
  docCount: number;
  lineCount: number;
};

export async function getSpendSummary(
  tenantId: string,
  options: { from: Date; to: Date; seasonId?: string | null }
): Promise<SpendSummary> {
  let fromDate = options.from;
  let toDate = options.to;

  if (options.seasonId) {
    const [season] = await db
      .select({ startDate: seasons.startDate, endDate: seasons.endDate })
      .from(seasons)
      .where(and(eq(seasons.tenantId, tenantId), eq(seasons.id, options.seasonId)))
      .limit(1);
    if (season) {
      fromDate = season.startDate;
      toDate = season.endDate;
    }
  }

  const docs = await db
    .select({ id: purchaseDocs.id })
    .from(purchaseDocs)
    .where(
      and(
        eq(purchaseDocs.tenantId, tenantId),
        gte(purchaseDocs.docDate, fromDate),
        lte(purchaseDocs.docDate, toDate)
      )
    );

  let spendTotalCents = 0;
  let refundTotalCents = 0;
  let lineCount = 0;

  for (const doc of docs) {
    const lines = await db
      .select({
        qty: purchaseLines.qty,
        unitCostCents: purchaseLines.unitCostCents,
        refundPct: purchaseLines.refundPct,
      })
      .from(purchaseLines)
      .where(
        and(
          eq(purchaseLines.tenantId, tenantId),
          eq(purchaseLines.purchaseDocId, doc.id)
        )
      );
    lineCount += lines.length;
    for (const l of lines) {
      const cost = l.unitCostCents * l.qty;
      spendTotalCents += cost;
      refundTotalCents += Math.round((cost * l.refundPct) / 100);
    }
  }

  return {
    spendTotalCents,
    refundTotalCents,
    netTotalCents: spendTotalCents - refundTotalCents,
    docCount: docs.length,
    lineCount,
  };
}

/** Summary per singolo documento d'acquisto. */
export async function getSpendSummaryByDocument(
  tenantId: string,
  docId: string
): Promise<SpendSummary | null> {
  const [doc] = await db
    .select({ id: purchaseDocs.id })
    .from(purchaseDocs)
    .where(
      and(
        eq(purchaseDocs.tenantId, tenantId),
        eq(purchaseDocs.id, docId)
      )
    )
    .limit(1);
  if (!doc) return null;

  const lines = await db
    .select({
      qty: purchaseLines.qty,
      unitCostCents: purchaseLines.unitCostCents,
      refundPct: purchaseLines.refundPct,
    })
    .from(purchaseLines)
    .where(
      and(
        eq(purchaseLines.tenantId, tenantId),
        eq(purchaseLines.purchaseDocId, doc.id)
      )
    );

  let spendTotalCents = 0;
  let refundTotalCents = 0;
  for (const l of lines) {
    const cost = l.unitCostCents * l.qty;
    spendTotalCents += cost;
    refundTotalCents += Math.round((cost * l.refundPct) / 100);
  }

  return {
    spendTotalCents,
    refundTotalCents,
    netTotalCents: spendTotalCents - refundTotalCents,
    docCount: 1,
    lineCount: lines.length,
  };
}

/** Summary per singolo movimento LOAD (carico). */
export async function getSpendSummaryByLoad(
  tenantId: string,
  moveId: string
): Promise<SpendSummary | null> {
  const [move] = await db
    .select({
      id: stockMoves.id,
      purchaseLineId: stockMoves.purchaseLineId,
      purchaseDocId: stockMoves.purchaseDocId,
    })
    .from(stockMoves)
    .where(
      and(
        eq(stockMoves.tenantId, tenantId),
        eq(stockMoves.id, moveId),
        isNull(stockMoves.fromLocationId)
      )
    )
    .limit(1);
  if (!move) return null;

  let spendTotalCents = 0;
  let refundTotalCents = 0;
  let docCount = move.purchaseDocId ? 1 : 0;

  if (move.purchaseLineId) {
    const [line] = await db
      .select({
        qty: purchaseLines.qty,
        unitCostCents: purchaseLines.unitCostCents,
        refundPct: purchaseLines.refundPct,
      })
      .from(purchaseLines)
      .where(
        and(
          eq(purchaseLines.tenantId, tenantId),
          eq(purchaseLines.id, move.purchaseLineId)
        )
      )
      .limit(1);
    if (line) {
      const cost = line.unitCostCents * line.qty;
      spendTotalCents = cost;
      refundTotalCents = Math.round((cost * line.refundPct) / 100);
    }
  }

  return {
    spendTotalCents,
    refundTotalCents,
    netTotalCents: spendTotalCents - refundTotalCents,
    docCount,
    lineCount: 1,
  };
}

export type TopProductRow = {
  productId: string;
  productName: string;
  qty: number;
  costCents: number;
};

export async function getTopProducts(
  tenantId: string,
  options: {
    from: Date;
    to: Date;
    metric: "qty" | "cost";
    limit?: number;
  }
): Promise<TopProductRow[]> {
  const fromDate = options.from;
  const toDate = options.to;
  const limit = options.limit ?? 20;

  const docIds = await db
    .select({ id: purchaseDocs.id })
    .from(purchaseDocs)
    .where(
      and(
        eq(purchaseDocs.tenantId, tenantId),
        gte(purchaseDocs.docDate, fromDate),
        lte(purchaseDocs.docDate, toDate)
      )
    );

  const idList = docIds.map((d) => d.id);
  if (idList.length === 0) return [];

  const rows = await db
    .select({
      productId: purchaseLines.productId,
      qty: purchaseLines.qty,
      unitCostCents: purchaseLines.unitCostCents,
      name: products.name,
    })
    .from(purchaseLines)
    .innerJoin(products, eq(purchaseLines.productId, products.id))
    .where(
      and(
        eq(purchaseLines.tenantId, tenantId),
        inArray(purchaseLines.purchaseDocId, idList)
      )
    );

  const byProduct = new Map<
    string,
    { productName: string; qty: number; costCents: number }
  >();
  for (const r of rows) {
    const cost = r.unitCostCents * r.qty;
    const cur = byProduct.get(r.productId);
    if (cur) {
      cur.qty += r.qty;
      cur.costCents += cost;
    } else {
      byProduct.set(r.productId, {
        productName: r.name,
        qty: r.qty,
        costCents: cost,
      });
    }
  }

  const sorted = Array.from(byProduct.entries())
    .map(([productId, v]) => ({
      productId,
      productName: v.productName,
      qty: v.qty,
      costCents: v.costCents,
    }))
    .sort((a, b) =>
      options.metric === "qty"
        ? b.qty - a.qty
        : b.costCents - a.costCents
    )
    .slice(0, limit);

  return sorted;
}

export async function getOrdersBySeason(
  tenantId: string,
  seasonId: string
): Promise<{ id: string; docNumber: string; docDate: Date; totalCents: number }[]> {
  const [season] = await db
    .select({ startDate: seasons.startDate, endDate: seasons.endDate })
    .from(seasons)
    .where(and(eq(seasons.tenantId, tenantId), eq(seasons.id, seasonId)))
    .limit(1);
  if (!season) return [];

  const docs = await db
    .select({
      id: purchaseDocs.id,
      docNumber: purchaseDocs.docNumber,
      docDate: purchaseDocs.docDate,
    })
    .from(purchaseDocs)
    .where(
      and(
        eq(purchaseDocs.tenantId, tenantId),
        gte(purchaseDocs.docDate, season.startDate),
        lte(purchaseDocs.docDate, season.endDate)
      )
    )
    .orderBy(desc(purchaseDocs.docDate));

  const result: { id: string; docNumber: string; docDate: Date; totalCents: number }[] = [];
  for (const doc of docs) {
    const lines = await db
      .select({
        qty: purchaseLines.qty,
        unitCostCents: purchaseLines.unitCostCents,
        refundPct: purchaseLines.refundPct,
      })
      .from(purchaseLines)
      .where(
        and(
          eq(purchaseLines.tenantId, tenantId),
          eq(purchaseLines.purchaseDocId, doc.id)
        )
      );
    let totalCents = 0;
    for (const l of lines) {
      const cost = l.unitCostCents * l.qty;
      totalCents += cost - Math.round((cost * l.refundPct) / 100);
    }
    result.push({
      id: doc.id,
      docNumber: doc.docNumber,
      docDate: doc.docDate,
      totalCents,
    });
  }
  return result;
}
