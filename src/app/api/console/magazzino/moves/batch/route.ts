// src/app/api/console/magazzino/moves/batch/route.ts
/*
POST /api/console/magazzino/moves/batch

Body: {
  type: "LOAD" | "TRANSFER" | "CONSUME" | "ADJUST",
  fromLocationId?: string | null,
  toLocationId?: string | null,
  lines: [{ productId: string, qty: number, note?: string }],
  note?: string,
  allowPartial?: boolean  // default false
}

Risposta: { ok, data: { created, rejectedLines? }, requestId }
*/
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { createBatchMove } from "@/services/moves.service";
import { z } from "zod";

const MoveTypeEnum = z.enum(["LOAD", "TRANSFER", "CONSUME", "ADJUST"]);

const BatchLineSchema = z.object({
  productId: z.string().uuid("productId deve essere un UUID valido"),
  qty: z.number().int("Quantità deve essere intera").positive("Quantità deve essere positiva"),
  note: z.string().optional().nullable(),
});

const BatchMoveSchema = z.object({
  type: MoveTypeEnum,
  fromLocationId: z.string().uuid().optional().nullable(),
  toLocationId: z.string().uuid().optional().nullable(),
  lines: z.array(BatchLineSchema).min(1, "Almeno una riga richiesta"),
  note: z.string().optional().nullable(),
  allowPartial: z.boolean().optional().default(false),
  allowAssortmentOverride: z.boolean().optional().default(false), // admin: skip bar assortment check
});

export async function POST(req: Request) {
  const started = performance.now();

  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401, {
        durationMs: performance.now() - started,
      });
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400, {
        durationMs: performance.now() - started,
      });
    }

    const body = await req.json().catch(() => ({}));
    const validation = BatchMoveSchema.safeParse(body);
    if (!validation.success) {
      const first = validation.error.errors[0];
      return fail("VALIDATION_ERROR", first?.message ?? "Dati non validi", 400, {
        durationMs: performance.now() - started,
      });
    }

    const input = validation.data;
    const result = await createBatchMove(session.tid, session.id ?? null, {
      type: input.type,
      fromLocationId: input.fromLocationId ?? null,
      toLocationId: input.toLocationId ?? null,
      lines: input.lines,
      note: input.note ?? null,
      allowPartial: input.allowPartial,
      allowAssortmentOverride: input.allowAssortmentOverride,
    });

    return respond(
      {
        created: result.created,
        ...(result.rejectedLines?.length ? { rejectedLines: result.rejectedLines } : {}),
      },
      201,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    const err = e as { code?: string; message?: string; details?: unknown; rejectedLines?: unknown[] };
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/MOVES/BATCH] POST error:", e);
    }
    const code = err.code ?? "SERVER_ERROR";
    const message = err.message ?? "Errore durante il batch movimenti";
    const status =
      code === "UNAUTHENTICATED"
        ? 401
        : code === "NO_TENANT" || code === "VALIDATION_ERROR" || code === "ASSORTMENT_REQUIRED"
          ? 400
          : code === "NOT_FOUND"
            ? 404
            : code === "INSUFFICIENT_STOCK"
              ? 400
              : 500;
    return fail(code, message, status, {
      durationMs: performance.now() - started,
      details: err.details,
    });
  }
}
