// src/app/api/console/magazzino/init/route.ts
/*
POST /api/console/magazzino/init - Inizializza location idempotente:
  Magazzino Centrale (warehouse), BAR_MAIN, BAR_MUSA, BAR_TOKYO (bar).
  Non duplica se esistono (per nome+tenant).
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { stockLocations } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";

const DEFAULT_LOCATIONS: { name: string; type: "warehouse" | "bar" }[] = [
  { name: "Magazzino Centrale", type: "warehouse" },
  { name: "BAR_MAIN", type: "bar" },
  { name: "BAR_MUSA", type: "bar" },
  { name: "BAR_TOKYO", type: "bar" },
];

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

    const names = DEFAULT_LOCATIONS.map((l) => l.name);
    const existing = await db
      .select({ id: stockLocations.id, name: stockLocations.name, type: stockLocations.type })
      .from(stockLocations)
      .where(
        and(
          eq(stockLocations.tenantId, session.tid),
          inArray(stockLocations.name, names)
        )
      );

    const existingNames = new Set(existing.map((r) => r.name));
    const toCreate = DEFAULT_LOCATIONS.filter((l) => !existingNames.has(l.name));
    const created: { id: string; name: string; type: string }[] = [];

    for (const loc of toCreate) {
      const [row] = await db
        .insert(stockLocations)
        .values({
          tenantId: session.tid,
          name: loc.name,
          type: loc.type,
        })
        .returning({
          id: stockLocations.id,
          name: stockLocations.name,
          type: stockLocations.type,
        });
      if (row) created.push({ id: row.id, name: row.name, type: row.type });
    }

    const allLocations = [
      ...existing.map((r) => ({ id: r.id, name: r.name, type: r.type })),
      ...created,
    ];

    return respond(
      {
        locations: allLocations,
        created: created.length,
      },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/INIT] POST error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante l'inizializzazione", 500, {
      durationMs: performance.now() - started,
    });
  }
}
