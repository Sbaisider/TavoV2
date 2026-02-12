// GET/POST /api/console/suppliers
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import * as suppliersRepo from "@/repos/suppliersRepo";
import { z } from "zod";

const CreateSchema = z.object({
  name: z.string().min(1, "Nome richiesto"),
  vat: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  phone: z.string().optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

const MAX_PAYLOAD = 64 * 1024;

export async function GET(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const { searchParams } = new URL(req.url);
    const activeOnly = searchParams.get("active") !== "false";
    const list = await suppliersRepo.listSuppliers(session.tid, { includeInactive: !activeOnly });
    return respond({ suppliers: list }, 200, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    const err = e as { code?: string; cause?: { code?: string }; message?: string };
    const pgCode = err?.cause?.code ?? err?.code;
    const msg = (err?.cause as { message?: string })?.message ?? err?.message ?? "";
    if (pgCode === "42P01" || msg.includes("does not exist")) {
      return respond({ suppliers: [] }, 200, { durationMs: performance.now() - started });
    }
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/SUPPLIERS] GET error:", e);
    return fail("SERVER_ERROR", "Errore caricamento fornitori", 500, { durationMs: performance.now() - started });
  }
}

export async function POST(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const raw = await req.text();
    if (raw.length > MAX_PAYLOAD) return fail("VALIDATION_ERROR", "Payload troppo grande", 413, { durationMs: performance.now() - started });
    const body = JSON.parse(raw) as unknown;
    const validation = CreateSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0]?.message ?? "Dati non validi", 400, { durationMs: performance.now() - started });
    }

    const supplier = await suppliersRepo.createSupplier(session.tid, validation.data);
    return respond({ supplier }, 201, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    const err = e as { code?: string; message?: string; details?: unknown };
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/SUPPLIERS] POST error:", e);
    const code = err.code ?? "SERVER_ERROR";
    const message = err.message ?? "Errore creazione fornitore";
    const status = code === "VALIDATION_ERROR" ? 400 : code === "CONFLICT" ? 409 : 500;
    return fail(code, message, status, { durationMs: performance.now() - started, details: err.details });
  }
}
