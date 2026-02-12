// GET /api/console/magazzino/analytics/by-season?seasonId=
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { getOrdersBySeason } from "@/services/analytics.service";

export async function GET(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const { searchParams } = new URL(req.url);
    const seasonId = searchParams.get("seasonId");
    if (!seasonId) {
      return fail("VALIDATION_ERROR", "seasonId richiesto", 400, { durationMs: performance.now() - started });
    }

    const orders = await getOrdersBySeason(session.tid, seasonId);
    return respond({ orders }, 200, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/MAGAZZINO/ANALYTICS/BY-SEASON] GET error:", e);
    return fail("SERVER_ERROR", "Errore analytics", 500, { durationMs: performance.now() - started });
  }
}
