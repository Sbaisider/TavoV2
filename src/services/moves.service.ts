// src/services/moves.service.ts
/**
 * Logica business per movimenti magazzino (batch).
 * Multi-tenant: tutti i dati sono scoped da tenantId.
 */
import { db } from "@/lib/db";
import { stockMoves, stockBalances, products, stockLocations, barProductAssortment } from "@/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";

export type MoveType = "LOAD" | "TRANSFER" | "CONSUME" | "ADJUST";

export type BatchMoveLine = {
  productId: string;
  qty: number;
  note?: string | null;
};

export type BatchMoveInput = {
  type: MoveType;
  fromLocationId?: string | null;
  toLocationId?: string | null;
  lines: BatchMoveLine[];
  note?: string | null;
  allowPartial?: boolean;
  allowAssortmentOverride?: boolean; // admin: skip bar assortment check for transfer/consume
  occurredAt?: Date;
  purchaseDocId?: string | null;
  linkPurchaseLineIds?: string[];
};

export type RejectedLine = {
  index: number;
  productId: string;
  qty: number;
  reason: string;
};

export type BatchMoveResult = {
  created: { id: string; createdAt: string | null }[];
  rejectedLines?: RejectedLine[];
};

const REASON_MAP: Record<MoveType, string> = {
  LOAD: "load",
  TRANSFER: "transfer",
  CONSUME: "consume",
  ADJUST: "adjust",
};

function toReason(type: MoveType): string {
  return REASON_MAP[type] ?? type.toLowerCase();
}

/** Serialize date-like to ISO string; never throws (driver may return string/number). */
function safeIso(d: Date | string | number | null | undefined): string | null {
  if (d == null) return null;
  if (typeof d === "string") return d;
  if (typeof d === "number") {
    try { return new Date(d).toISOString(); } catch { return null; }
  }
  if (d instanceof Date) return d.toISOString();
  try { return new Date(d as unknown as number).toISOString(); } catch { return null; }
}

/**
 * Valida e crea un batch di movimenti in una transazione unica.
 * - Valida tenant (caller deve passare tenantId autorizzato).
 * - qty intero > 0.
 * - Location e product devono appartenere al tenant.
 * - Per TRANSFER/CONSUME: verifica stock sufficiente in fromLocationId.
 * - allowPartial: applica solo righe valide e ritorna rejectedLines; altrimenti fail al primo errore.
 */
export async function createBatchMove(
  tenantId: string,
  userId: string | null,
  input: BatchMoveInput
): Promise<BatchMoveResult> {
  const reason = toReason(input.type);
  const allowPartial = input.allowPartial ?? false;
  const fromId = input.fromLocationId ?? null;
  const toId = input.toLocationId ?? null;

  // Validazione tipo + location
  if (input.type === "LOAD" && !toId) {
    throw { code: "VALIDATION_ERROR", message: "Carico richiede toLocationId" };
  }
  if (input.type === "TRANSFER" && (!fromId || !toId)) {
    throw { code: "VALIDATION_ERROR", message: "Trasferimento richiede fromLocationId e toLocationId" };
  }
  if ((input.type === "CONSUME" || input.type === "ADJUST") && !fromId) {
    throw { code: "VALIDATION_ERROR", message: "Consumo/Rettifica richiede fromLocationId" };
  }

  if (!input.lines.length) {
    throw { code: "VALIDATION_ERROR", message: "Almeno una riga richiesta" };
  }

  // Carica prodotti e location del tenant (multi-tenant)
  const productIds = [...new Set(input.lines.map((l) => l.productId))];
  const productsRows = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.tenantId, tenantId), inArray(products.id, productIds)));
  const validProductIds = new Set(productsRows.map((p) => p.id));

  const locIds: string[] = [fromId, toId].filter(Boolean) as string[];
  let validFrom = true,
    validTo = true;
  const locIdToType = new Map<string, string>();
  if (locIds.length) {
    const locRows = await db
      .select({ id: stockLocations.id, type: stockLocations.type })
      .from(stockLocations)
      .where(and(eq(stockLocations.tenantId, tenantId), inArray(stockLocations.id, locIds)));
    const validLocIds = new Set(locRows.map((l) => l.id));
    locRows.forEach((l) => locIdToType.set(l.id, l.type));
    if (fromId && !validLocIds.has(fromId)) validFrom = false;
    if (toId && !validLocIds.has(toId)) validTo = false;
  }

  // Bar assortment: for TRANSFER to bar or CONSUME/ADJUST from bar, each product must be in bar_product_assortment (unless allowAssortmentOverride)
  const rejectedByAssortment = new Set<number>();
  if (!input.allowAssortmentOverride) {
    const barLocationId = input.type === "TRANSFER" ? toId : (input.type === "CONSUME" || input.type === "ADJUST") ? fromId : null;
    if (barLocationId && locIdToType.get(barLocationId) === "bar") {
      const assortmentRows = await db
        .select({ productId: barProductAssortment.productId })
        .from(barProductAssortment)
        .where(and(eq(barProductAssortment.tenantId, tenantId), eq(barProductAssortment.barLocationId, barLocationId), inArray(barProductAssortment.productId, productIds)));
      const allowedProductIds = new Set(assortmentRows.map((r) => r.productId));
      for (let i = 0; i < input.lines.length; i++) {
        if (!allowedProductIds.has(input.lines[i].productId)) {
          rejectedByAssortment.add(i);
          if (!allowPartial) {
            throw {
              code: "ASSORTMENT_REQUIRED",
              message: `Riga ${i + 1}: prodotto non in assortimento del bar. Aggiungi il prodotto all'assortimento o usa override admin.`,
              details: { index: i, productId: input.lines[i].productId },
            };
          }
          rejectedLines.push({
            index: i,
            productId: input.lines[i].productId,
            qty: input.lines[i].qty,
            reason: "Prodotto non in assortimento bar",
          });
        }
      }
    }
  }

  // Stock disponibile per from (solo per TRANSFER/CONSUME)
  let balances: Map<string, number> = new Map();
  if (fromId && (input.type === "TRANSFER" || input.type === "CONSUME")) {
    const balRows = await db
      .select({ productId: stockBalances.productId, qty: stockBalances.qty })
      .from(stockBalances)
      .where(
        and(
          eq(stockBalances.tenantId, tenantId),
          eq(stockBalances.locationId, fromId),
          inArray(stockBalances.productId, productIds)
        )
      );
    balRows.forEach((r) => balances.set(r.productId, parseFloat(r.qty)));
  }

  const rejectedLines: RejectedLine[] = [];
  const validLines: BatchMoveLine[] = [];

  for (let i = 0; i < input.lines.length; i++) {
    if (rejectedByAssortment.has(i)) continue;
    const line = input.lines[i];
    const qtyInt = Number(line.qty);
    if (!Number.isInteger(qtyInt) || qtyInt <= 0) {
      if (allowPartial) {
        rejectedLines.push({
          index: i,
          productId: line.productId,
          qty: line.qty,
          reason: "Quantità deve essere un intero positivo",
        });
        continue;
      }
      throw {
        code: "VALIDATION_ERROR",
        message: `Riga ${i + 1}: quantità deve essere un intero positivo`,
        details: { index: i, productId: line.productId, qty: line.qty },
      };
    }

    if (!validProductIds.has(line.productId)) {
      if (allowPartial) {
        rejectedLines.push({
          index: i,
          productId: line.productId,
          qty: line.qty,
          reason: "Prodotto non trovato o non appartiene al tenant",
        });
        continue;
      }
      throw {
        code: "NOT_FOUND",
        message: `Riga ${i + 1}: prodotto non trovato`,
        details: { index: i, productId: line.productId },
      };
    }

    if (!validFrom || !validTo) {
      const msg = !validFrom ? "Location di origine non trovata" : "Location di destinazione non trovata";
      if (allowPartial) {
        rejectedLines.push({ index: i, productId: line.productId, qty: line.qty, reason: msg });
        continue;
      }
      throw { code: "NOT_FOUND", message: msg };
    }

    if (fromId && (input.type === "TRANSFER" || input.type === "CONSUME")) {
      const available = balances.get(line.productId) ?? 0;
      const afterQty = available - qtyInt;
      if (afterQty < 0) {
        if (allowPartial) {
          rejectedLines.push({
            index: i,
            productId: line.productId,
            qty: line.qty,
            reason: `Stock insufficiente (disponibile ${available})`,
          });
          continue;
        }
        throw {
          code: "INSUFFICIENT_STOCK",
          message: `Riga ${i + 1}: stock insufficiente (disponibile ${available}, richiesto ${qtyInt})`,
          details: { index: i, productId: line.productId, available, requested: qtyInt },
        };
      }
      balances.set(line.productId, afterQty);
    }

    validLines.push({ ...line, qty: qtyInt });
  }

  if (validLines.length === 0) {
    throw {
      code: "VALIDATION_ERROR",
      message: "Nessuna riga valida da processare",
      rejectedLines,
    };
  }

  const now = input.occurredAt ?? new Date();
  const globalNote = input.note ?? null;
  const linkIds = input.linkPurchaseLineIds ?? [];

  const result = await db.transaction(async (tx) => {
    const created: { id: string; createdAt: string | null }[] = [];

    for (let idx = 0; idx < validLines.length; idx++) {
      const line = validLines[idx];
      const qty = line.qty;
      const purchaseLineId = linkIds[idx] ?? null;
      const [move] = await tx
        .insert(stockMoves)
        .values({
          tenantId,
          productId: line.productId,
          fromLocationId: fromId,
          toLocationId: toId,
          qty: String(qty),
          reason,
          note: line.note ?? globalNote,
          createdByUserId: userId,
          occurredAt: now,
          purchaseDocId: input.purchaseDocId ?? null,
          purchaseLineId,
        })
        .returning({ id: stockMoves.id, createdAt: stockMoves.createdAt });

      if (move) created.push({ id: move.id, createdAt: safeIso(move.createdAt) ?? null });

      // Decrement from
      if (fromId) {
        await tx
          .insert(stockBalances)
          .values({
            tenantId,
            productId: line.productId,
            locationId: fromId,
            qty: sql`COALESCE((SELECT qty FROM ${stockBalances} WHERE ${stockBalances.productId} = ${line.productId} AND ${stockBalances.locationId} = ${fromId} AND ${stockBalances.tenantId} = ${tenantId}), 0)::numeric - ${qty}::numeric`,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [stockBalances.productId, stockBalances.locationId],
            set: {
              qty: sql`${stockBalances.qty} - ${qty}::numeric`,
              updatedAt: now,
            },
          });
      }

      // Increment to
      if (toId) {
        await tx
          .insert(stockBalances)
          .values({
            tenantId,
            productId: line.productId,
            locationId: toId,
            qty: sql`COALESCE((SELECT qty FROM ${stockBalances} WHERE ${stockBalances.productId} = ${line.productId} AND ${stockBalances.locationId} = ${toId} AND ${stockBalances.tenantId} = ${tenantId}), 0)::numeric + ${qty}::numeric`,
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
    }

    return { created, rejectedLines: allowPartial && rejectedLines.length ? rejectedLines : undefined };
  });

  return result;
}
