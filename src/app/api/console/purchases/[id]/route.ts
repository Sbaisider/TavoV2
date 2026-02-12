// GET /api/console/purchases/[id]
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { getPurchaseDoc } from "@/services/purchases.service";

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
    const doc = await getPurchaseDoc(session.tid, id);
    if (!doc) return fail("NOT_FOUND", "Documento non trovato", 404, { durationMs: performance.now() - started });
    return respond({ doc }, 200, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/PURCHASES/ID] GET error:", e);
    return fail("SERVER_ERROR", "Errore caricamento documento", 500, { durationMs: performance.now() - started });
  }
}
