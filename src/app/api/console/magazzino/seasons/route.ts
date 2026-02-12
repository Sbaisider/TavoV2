// GET /api/console/magazzino/seasons - Lista stagioni del tenant
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { seasons } from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";

export async function GET() {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const rows = await db
      .select({
        id: seasons.id,
        name: seasons.name,
        startDate: seasons.startDate,
        endDate: seasons.endDate,
      })
      .from(seasons)
      .where(eq(seasons.tenantId, session.tid))
      .orderBy(asc(seasons.startDate));

    return respond(
      { seasons: rows.map((r) => ({ id: r.id, name: r.name, startDate: (toIsoDate(r.startDate) ?? "").slice(0, 10), endDate: (toIsoDate(r.endDate) ?? "").slice(0, 10) })) },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    const err = e as { cause?: { code?: string }; message?: string };
    if (err?.cause?.code === "42P01" || (err?.message ?? "").includes("does not exist")) {
      return respond({ seasons: [] }, 200, { durationMs: performance.now() - started });
    }
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/MAGAZZINO/SEASONS] GET error:", e);
    return fail("SERVER_ERROR", "Errore caricamento stagioni", 500, { durationMs: performance.now() - started });
  }
}
