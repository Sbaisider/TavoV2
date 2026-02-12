/*
POST /api/console/magazzino/ocr/commit

Body Zod:
  locationId?, supplier?: { id?, name?, vat? } | null,
  doc?: { type:'BOLLA'|'FATTURA', number:string, date:string(YYYY-MM-DD) } | null,
  lines: [ { productId, qty, unitCostCents?, refundPct?, vatPct?, note? }
         | { create:{ name, unit, barcode?, brand?, volumeMl?, aliases? }, qty, unitCostCents?, refundPct?, vatPct?, note? } ],
  note?, occurredAt? (ISO), idempotencyKey?

- Resolve locationId default ensureCentralWarehouse.
- Resolve supplier: id -> use (ensure tid); name -> findOrCreate by name; else null.
- If doc present and supplier: create purchase_doc + purchase_lines (creating products as needed), then apply LOAD moves (occurred_at = occurredAt ?? doc.date).
- Else: create LOAD batch move only.
- Idempotency (persisted): if idempotencyKey exists, return stored response_json (response_body); else compute, store in idempotency_keys, return.
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { products, stockLocations, stockMoves } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";
import { createBatchMove } from "@/services/moves.service";
import { ensureCentralWarehouse } from "@/services/locations.service";
import { applyPurchaseDocToStock } from "@/services/purchases.service";
import * as purchasesRepo from "@/repos/purchasesRepo";
import * as suppliersRepo from "@/repos/suppliersRepo";
import {
  getIdempotentResponse,
  setIdempotentResponse,
  getOcrCommitRoute,
} from "@/services/idempotency.service";
import { findOrCreateByNormalizedName } from "@/services/products.repo";
import { addAlias } from "@/services/aliases.service";
import { normalizeProductName } from "@/lib/productMatch";
import { z } from "zod";

const MAX_PAYLOAD = 512 * 1024;

const CreateProductSchema = z.object({
  name: z.string().min(1, "Nome richiesto"),
  unit: z.enum(["bottle", "pcs", "kg"]),
  barcode: z.string().optional(),
  brand: z.string().optional(),
  volumeMl: z.number().int().min(0).optional(),
  aliases: z.array(z.string()).optional(),
});

const LineWithProductIdSchema = z.object({
  productId: z.string().uuid(),
  qty: z.number().int().positive(),
  unitCostCents: z.number().int().min(0).optional(),
  refundPct: z.number().int().min(0).max(100).optional(),
  vatPct: z.number().int().min(0).max(100).optional().nullable(),
  note: z.string().optional(),
});

const LineWithCreateSchema = z.object({
  create: CreateProductSchema,
  qty: z.number().int().positive(),
  unitCostCents: z.number().int().min(0).optional(),
  refundPct: z.number().int().min(0).max(100).optional(),
  vatPct: z.number().int().min(0).max(100).optional().nullable(),
  note: z.string().optional(),
});

const CommitLineSchema = z.union([LineWithProductIdSchema, LineWithCreateSchema]);

const SupplierSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().optional(),
  vat: z.string().optional(),
}).nullable().optional();

const DocSchema = z.object({
  type: z.enum(["BOLLA", "FATTURA"]),
  number: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD"),
}).nullable().optional();

const CommitSchema = z.object({
  locationId: z.string().uuid().optional().nullable(),
  supplier: SupplierSchema,
  doc: DocSchema,
  lines: z.array(CommitLineSchema).min(1, "Almeno una riga richiesta"),
  note: z.string().optional().nullable(),
  occurredAt: z.string().datetime().optional().nullable(),
  idempotencyKey: z.string().optional().nullable(),
});

export type LineResult = {
  index: number;
  status: "accepted" | "rejected";
  reason?: string;
  resolvedProductId: string | null;
  qty: number;
};

export async function POST(req: Request) {
  const started = performance.now();

  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const raw = await req.text();
    if (raw.length > MAX_PAYLOAD) return fail("VALIDATION_ERROR", "Payload troppo grande", 413, { durationMs: performance.now() - started });
    const body = JSON.parse(raw) as unknown;
    const validation = CommitSchema.safeParse(body);
    if (!validation.success) {
      const first = validation.error.errors[0];
      return fail("VALIDATION_ERROR", first?.message ?? "Dati non validi", 400, { durationMs: performance.now() - started });
    }

    const { locationId: requestedLocationId, supplier: supplierInput, doc: docInput, lines: rawLines, note, occurredAt, idempotencyKey } = validation.data;
    const route = getOcrCommitRoute();

    if (idempotencyKey?.trim()) {
      const cached = await getIdempotentResponse(session.tid, route, idempotencyKey.trim());
      if (cached) return respond(cached.responseBody, cached.responseStatus, { durationMs: performance.now() - started }); // stored response_json
    }

    let toLocationId = requestedLocationId ?? null;
    if (!toLocationId) toLocationId = await ensureCentralWarehouse(session.tid);
    else {
      const [loc] = await db.select({ id: stockLocations.id }).from(stockLocations).where(and(eq(stockLocations.tenantId, session.tid), eq(stockLocations.id, toLocationId))).limit(1);
      if (!loc) return fail("NOT_FOUND", "Location non trovata", 404, { durationMs: performance.now() - started });
    }

    let supplierId: string | null = null;
    if (supplierInput?.id) {
      const s = await suppliersRepo.getSupplier(session.tid, supplierInput.id);
      if (s) supplierId = s.id;
    } else if (supplierInput?.name?.trim()) {
      const { id } = await suppliersRepo.findOrCreateSupplierByName(session.tid, supplierInput.name.trim(), { vat: supplierInput.vat ?? undefined });
      supplierId = id;
    }

    const productList = await db.select({ id: products.id, name: products.name }).from(products).where(and(eq(products.tenantId, session.tid), eq(products.active, true)));
    const nameToId = new Map<string, string>();
    for (const p of productList) {
      const n = normalizeProductName(p.name);
      if (n) nameToId.set(n, p.id);
    }

    const purchaseLinesResolved: { productId: string; qty: number; unitCostCents: number; refundPct: number; vatPct: number | null; note: string | null }[] = [];
    let createdProductsCount = 0;

    for (const line of rawLines) {
      let productId: string;
      const qty = line.qty;
      const unitCostCents = line.unitCostCents ?? 0;
      const refundPct = Math.min(100, Math.max(0, line.refundPct ?? 0));
      const vatPct = line.vatPct ?? null;
      const lineNote = line.note ?? null;

      if ("productId" in line) {
        productId = line.productId;
      } else {
        const create = line.create;
        const normalized = normalizeProductName(create.name);
        let id = normalized ? nameToId.get(normalized) : undefined;
        if (!id) {
          const { id: newId, created } = await findOrCreateByNormalizedName(session.tid, {
            name: create.name.trim(),
            unit: create.unit,
            barcode: create.barcode?.trim() || null,
            brand: create.brand ?? null,
            volumeMl: create.volumeMl ?? null,
          });
          id = newId;
          nameToId.set(normalized, id);
          if (created) createdProductsCount++;
          for (const al of create.aliases ?? []) {
            if (al?.trim()) await addAlias(session.tid, id, al.trim());
          }
        }
        productId = id;
      }
      purchaseLinesResolved.push({ productId, qty, unitCostCents, refundPct, vatPct, note: lineNote });
    }

    let createdMoves: { id: string; createdAt: string | null }[] = [];
    let createdDocId: string | null = null;
    const details: { warning?: string } = {};

    if (docInput && supplierId) {
      const docDate = new Date(docInput.date);
      const { id: docId, lineIds } = await purchasesRepo.createPurchaseDocWithLines({
        tenantId: session.tid,
        supplierId,
        docType: docInput.type,
        docNumber: docInput.number.trim(),
        docDate,
        createdByUserId: session.id ?? null,
        lines: purchaseLinesResolved.map((l) => ({ productId: l.productId, qty: l.qty, unitCostCents: l.unitCostCents, refundPct: l.refundPct, vatPct: l.vatPct, note: l.note })),
      });
      createdDocId = docId;
      const occurred = occurredAt ? new Date(occurredAt) : docDate;
      const result = await applyPurchaseDocToStock(session.tid, docId, toLocationId!, session.id ?? null);
      const moveIds = result.moveIds;
      if (moveIds.length) {
        const moveRows = await db.select({ id: stockMoves.id, createdAt: stockMoves.createdAt }).from(stockMoves).where(and(eq(stockMoves.tenantId, session.tid), eq(stockMoves.purchaseDocId, docId)));
        const byId = new Map(moveRows.map((m) => [m.id, m]));
        createdMoves = moveIds.map((id) => ({ id, createdAt: toIsoDate(byId.get(id)?.createdAt) ?? null }));
      }
      if (occurredAt) {
        await db.update(stockMoves).set({ occurredAt: new Date(occurredAt) }).where(and(eq(stockMoves.tenantId, session.tid), eq(stockMoves.purchaseDocId, docId)));
      }
    } else {
      if (docInput && !supplierId) details.warning = "Documento ignorato: fornitore non risolto. Crea o seleziona fornitore per collegare acquisti.";
      const batchLines = purchaseLinesResolved.map((l) => ({ productId: l.productId, qty: l.qty }));
      const result = await createBatchMove(session.tid, session.id ?? null, {
        type: "LOAD",
        toLocationId,
        lines: batchLines,
        note: note ?? null,
        allowPartial: true,
        occurredAt: occurredAt ? new Date(occurredAt) : undefined,
      });
      createdMoves = result.created ?? [];
    }

    const data = {
      createdMoves,
      createdDocId,
      createdProductsCount,
      ...(Object.keys(details).length ? { details } : {}),
    };

    if (idempotencyKey?.trim()) {
      await setIdempotentResponse(session.tid, route, idempotencyKey.trim(), 201, data);
    }
    return respond(data, 201, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    const err = e as { code?: string; message?: string };
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/MAGAZZINO/OCR/COMMIT] POST error:", e);
    const code = err.code ?? "SERVER_ERROR";
    const message = err.message ?? "Errore durante il commit OCR";
    const status = code === "NOT_FOUND" ? 404 : code === "VALIDATION_ERROR" || code === "NO_TENANT" ? 400 : 500;
    return fail(code, message, status, { durationMs: performance.now() - started });
  }
}
