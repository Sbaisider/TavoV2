// src/app/api/console/magazzino/seed-catalog/route.ts
/*
POST /api/console/magazzino/seed-catalog - Inserisce catalogo starter bottiglie (idempotente).
Usa normalizedName per evitare duplicati.
Risposta: { ok, data: { created, skipped }, requestId }
*/
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { seedStarterCatalog } from "@/services/magazzino.service";

export async function POST() {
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

    const result = await seedStarterCatalog(session.tid);

    return respond(
      { created: result.created, skipped: result.skipped },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/SEED-CATALOG] POST error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il seed del catalogo", 500, {
      durationMs: performance.now() - started,
    });
  }
}
