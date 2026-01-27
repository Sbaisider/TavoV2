// src/app/api/console/magazzino/locations/route.ts
/*
GET /api/console/magazzino/locations - Lista location del tenant
POST /api/console/magazzino/locations - Crea location (solo warehouse per ora)
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { stockLocations } from "@/db/schema";
import { eq } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";
import { z } from "zod";

const LocationTypeEnum = z.enum(["warehouse", "bar", "other"]);

const CreateLocationSchema = z.object({
  name: z.string().min(1, "Nome location richiesto"),
  type: LocationTypeEnum.optional().default("warehouse"),
});

export async function GET(req: Request) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    const locations = await db
      .select({
        id: stockLocations.id,
        name: stockLocations.name,
        type: stockLocations.type,
        createdAt: stockLocations.createdAt,
      })
      .from(stockLocations)
      .where(eq(stockLocations.tenantId, session.tid))
      .orderBy(stockLocations.name);

    return respond({
      locations: locations.map((l) => ({
        id: l.id,
        name: l.name,
        type: l.type,
        createdAt: l.createdAt?.toISOString() || null,
      })),
    });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/LOCATIONS] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il caricamento delle location", 500);
  }
}

export async function POST(req: Request) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    const body = await req.json().catch(() => ({}));
    const validation = CreateLocationSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400);
    }

    const { name, type } = validation.data;

    // Crea location
    const [newLocation] = await db
      .insert(stockLocations)
      .values({
        tenantId: session.tid,
        name: name,
        type: type || "warehouse",
      })
      .returning({
        id: stockLocations.id,
        name: stockLocations.name,
        type: stockLocations.type,
        createdAt: stockLocations.createdAt,
      });

    return respond({
      location: {
        id: newLocation.id,
        name: newLocation.name,
        type: newLocation.type,
        createdAt: newLocation.createdAt?.toISOString() || null,
      },
    });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/LOCATIONS] POST error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante la creazione della location", 500);
  }
}
