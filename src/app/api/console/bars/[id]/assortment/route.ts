// src/app/api/console/bars/[id]/assortment/route.ts
/*
GET /api/console/bars/[id]/assortment - Lista productId in assortimento.
PUT /api/console/bars/[id]/assortment - Imposta assortimento (idempotente). Body: { productIds: string[] }
Risposta: { ok, data, requestId }
*/
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { getAssortment, setAssortment } from "@/services/assortment.service";
import { z } from "zod";

const PutAssortmentSchema = z.object({
  productIds: z.array(z.string().uuid()).default([]),
});

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    }
    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });
    }

    const { id } = await params;
    const productIds = await getAssortment(session.tid, id);
    return respond({ productIds }, 200, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/BARS/ASSORTMENT] GET error:", e);
    return fail("SERVER_ERROR", "Errore durante il caricamento dell'assortimento", 500, { durationMs: performance.now() - started });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    }
    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const validation = PutAssortmentSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0]?.message ?? "Dati non validi", 400, { durationMs: performance.now() - started });
    }

    await setAssortment(session.tid, id, validation.data.productIds);
    const productIds = await getAssortment(session.tid, id);
    return respond({ productIds }, 200, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    const err = e as { code?: string; message?: string };
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/BARS/ASSORTMENT] PUT error:", e);
    const code = err.code ?? "SERVER_ERROR";
    const message = err.message ?? "Errore durante il salvataggio dell'assortimento";
    const status =
      code === "NOT_FOUND" ? 404
      : code === "VALIDATION_ERROR" ? 400
      : code === "MIGRATION_REQUIRED" ? 503
      : 500;
    return fail(code, message, status, { durationMs: performance.now() - started });
  }
}
