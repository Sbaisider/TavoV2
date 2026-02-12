// POST /api/console/purchases/[id]/apply-to-stock - Genera LOAD moves per documento, occurred_at = doc_date
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { applyPurchaseDocToStock } from "@/services/purchases.service";
import { ensureCentralWarehouse } from "@/services/locations.service";
import { z } from "zod";

const BodySchema = z.object({
  locationId: z.string().uuid().optional().nullable(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const { id: docId } = await params;
    const body = await req.json().catch(() => ({}));
    const parsed = BodySchema.safeParse(body);
    const locationId = parsed.success && parsed.data.locationId
      ? parsed.data.locationId
      : await ensureCentralWarehouse(session.tid);

    const result = await applyPurchaseDocToStock(
      session.tid,
      docId,
      locationId,
      session.id ?? null
    );
    return respond(
      { moveIds: result.moveIds },
      201,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    const err = e as { code?: string; message?: string };
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/PURCHASES/APPLY-TO-STOCK] POST error:", e);
    const code = err.code ?? "SERVER_ERROR";
    const message = err.message ?? "Errore applicazione a stock";
    const status = code === "NOT_FOUND" ? 404 : code === "VALIDATION_ERROR" ? 400 : 500;
    return fail(code, message, status, { durationMs: performance.now() - started });
  }
}
