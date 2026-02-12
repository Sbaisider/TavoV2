// GET/PATCH /api/console/suppliers/[id]
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import * as suppliersRepo from "@/repos/suppliersRepo";
import { z } from "zod";

const UpdateSchema = z.object({
  name: z.string().min(1).optional(),
  vat: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  phone: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
});

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const { id } = await params;
    const supplier = await suppliersRepo.getSupplier(session.tid, id);
    if (!supplier) return fail("NOT_FOUND", "Fornitore non trovato", 404, { durationMs: performance.now() - started });
    return respond({ supplier }, 200, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/SUPPLIERS/ID] GET error:", e);
    return fail("SERVER_ERROR", "Errore caricamento fornitore", 500, { durationMs: performance.now() - started });
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const validation = UpdateSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0]?.message ?? "Dati non validi", 400, { durationMs: performance.now() - started });
    }

    const supplier = await suppliersRepo.updateSupplier(session.tid, id, validation.data);
    if (!supplier) return fail("NOT_FOUND", "Fornitore non trovato", 404, { durationMs: performance.now() - started });
    return respond({ supplier }, 200, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    const err = e as { code?: string; message?: string; details?: unknown };
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/SUPPLIERS/ID] PATCH error:", e);
    const code = err.code ?? "SERVER_ERROR";
    const message = err.message ?? "Errore aggiornamento fornitore";
    const status = code === "VALIDATION_ERROR" ? 400 : code === "CONFLICT" ? 409 : 500;
    return fail(code, message, status, { durationMs: performance.now() - started, details: err.details });
  }
}
