// GET /api/console/magazzino/analytics/top-products?from=&to=&metric=qty|cost&limit=
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { getTopProducts } from "@/services/analytics.service";

export async function GET(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const { searchParams } = new URL(req.url);
    const fromStr = searchParams.get("from");
    const toStr = searchParams.get("to");
    const metric = (searchParams.get("metric") ?? "qty") as "qty" | "cost";
    const limit = searchParams.get("limit");
    const from = fromStr ? new Date(fromStr) : new Date(new Date().getFullYear(), 0, 1);
    const to = toStr ? new Date(toStr) : new Date();
    if (isNaN(from.getTime()) || isNaN(to.getTime())) {
      return fail("VALIDATION_ERROR", "Date non valide", 400, { durationMs: performance.now() - started });
    }

    const list = await getTopProducts(session.tid, {
      from,
      to,
      metric,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
    return respond({ products: list }, 200, { durationMs: performance.now() - started });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/MAGAZZINO/ANALYTICS/TOP-PRODUCTS] GET error:", e);
    return fail("SERVER_ERROR", "Errore analytics", 500, { durationMs: performance.now() - started });
  }
}
