// GET/POST /api/console/purchases
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { listPurchaseDocs, createPurchaseDoc } from "@/services/purchases.service";
import { z } from "zod";

const LineSchema = z.object({
  productId: z.string().uuid(),
  qty: z.number().int().positive(),
  unitCostCents: z.number().int().min(0).optional().default(0),
  refundPct: z.number().int().min(0).max(100).optional().default(0),
  vatPct: z.number().int().min(0).max(100).optional().nullable(),
});

export async function GET(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const { searchParams } = new URL(req.url);
    const limit = searchParams.get("limit");
    const list = await listPurchaseDocs(session.tid, { limit: limit ? parseInt(limit, 10) : undefined });
    return respond({ purchases: list }, 200, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    const err = e as { code?: string; cause?: { code?: string; message?: string }; message?: string };
    const pgCode = err?.cause?.code ?? err?.code;
    const msg = err?.cause?.message ?? err?.message ?? "";
    if (pgCode === "42P01" || msg.includes("does not exist")) {
      return respond({ purchases: [] }, 200, { durationMs: performance.now() - started });
    }
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/PURCHASES] GET error:", e);
    return fail("SERVER_ERROR", "Errore caricamento documenti", 500, { durationMs: performance.now() - started });
  }
}

const CreateSchema = z.object({
  supplierId: z.string().uuid(),
  docType: z.enum(["BOLLA", "FATTURA"]),
  docNumber: z.string().min(1, "Numero documento richiesto"),
  docDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data YYYY-MM-DD"),
  currency: z.string().optional().default("EUR"),
  note: z.string().optional().nullable(),
  lines: z.array(LineSchema).min(1, "Almeno una riga"),
  locationId: z.string().uuid().optional().nullable(),
  createStockMoves: z.boolean().optional().default(true),
});

export async function POST(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const body = await req.json().catch(() => ({}));
    const validation = CreateSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0]?.message ?? "Dati non validi", 400, { durationMs: performance.now() - started });
    }

    const result = await createPurchaseDoc(session.tid, session.id ?? null, validation.data);
    return respond(result, 201, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    const err = e as { code?: string; message?: string };
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/PURCHASES] POST error:", e);
    const code = err.code ?? "SERVER_ERROR";
    const message = err.message ?? "Errore creazione documento";
    const status = code === "VALIDATION_ERROR" ? 400 : 500;
    return fail(code, message, status, { durationMs: performance.now() - started });
  }
}
