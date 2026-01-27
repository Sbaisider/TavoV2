// src/app/api/console/magazzino/init/route.ts
/*
POST /api/console/magazzino/init - Inizializza location "Magazzino Centrale" se non esiste
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { stockLocations } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";

export async function POST() {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    // Verifica se esiste già una location "Magazzino Centrale"
    const existing = await db
      .select({ id: stockLocations.id })
      .from(stockLocations)
      .where(
        and(
          eq(stockLocations.tenantId, session.tid),
          eq(stockLocations.name, "Magazzino Centrale")
        )
      )
      .limit(1);

    if (existing.length > 0) {
      return respond({
        location: {
          id: existing[0].id,
          name: "Magazzino Centrale",
        },
        created: false,
      });
    }

    // Crea location di default
    const [newLocation] = await db
      .insert(stockLocations)
      .values({
        tenantId: session.tid,
        name: "Magazzino Centrale",
        type: "warehouse",
      })
      .returning({
        id: stockLocations.id,
        name: stockLocations.name,
        type: stockLocations.type,
      });

    return respond({
      location: {
        id: newLocation.id,
        name: newLocation.name,
        type: newLocation.type,
      },
      created: true,
    });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/INIT] POST error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante l'inizializzazione", 500);
  }
}
