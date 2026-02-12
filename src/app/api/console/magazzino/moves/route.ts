// src/app/api/console/magazzino/moves/route.ts
/*
POST /api/console/magazzino/moves - Crea movimento stock (load/adjust/transfer)
Aggiorna automaticamente stock_balances
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { stockMoves, stockBalances, products, stockLocations } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";
import { z } from "zod";

const MoveReasonEnum = z.enum(["load", "adjust", "transfer"]);

const CreateMoveSchema = z.object({
  productId: z.string().uuid("productId deve essere un UUID valido"),
  fromLocationId: z.string().uuid().optional().nullable(), // null per carichi
  toLocationId: z.string().uuid().optional().nullable(), // null per scarichi/rettifiche negative
  qty: z.number().positive("Quantità deve essere positiva"),
  reason: MoveReasonEnum,
  note: z.string().optional().nullable(),
}).refine(
  (data) => {
    // Per transfer: entrambe le location devono essere presenti
    if (data.reason === "transfer") {
      return data.fromLocationId && data.toLocationId;
    }
    // Per load: solo toLocationId
    if (data.reason === "load") {
      return !data.fromLocationId && data.toLocationId;
    }
    // Per adjust: almeno una location
    return data.fromLocationId || data.toLocationId;
  },
  {
    message: "Location non valide per il tipo di movimento",
  }
);

function isUuid(value: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
}

export async function POST(req: Request) {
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

    const body = await req.json().catch(() => ({}));
    const validation = CreateMoveSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400, {
        durationMs: performance.now() - started,
      });
    }

    const { productId, fromLocationId, toLocationId, qty, reason, note } = validation.data;

    // Verifica che il prodotto esista e appartenga al tenant
    const [product] = await db
      .select({ id: products.id, name: products.name })
      .from(products)
      .where(and(eq(products.id, productId), eq(products.tenantId, session.tid)))
      .limit(1);

    if (!product) {
      return fail("NOT_FOUND", "Prodotto non trovato", 404, {
        durationMs: performance.now() - started,
      });
    }

    // Verifica che le location esistano e appartengano al tenant
    if (fromLocationId) {
      const [fromLoc] = await db
        .select({ id: stockLocations.id })
        .from(stockLocations)
        .where(and(eq(stockLocations.id, fromLocationId), eq(stockLocations.tenantId, session.tid)))
        .limit(1);

      if (!fromLoc) {
        return fail("NOT_FOUND", "Location di origine non trovata", 404, {
          durationMs: performance.now() - started,
        });
      }
    }

    if (toLocationId) {
      const [toLoc] = await db
        .select({ id: stockLocations.id })
        .from(stockLocations)
        .where(and(eq(stockLocations.id, toLocationId), eq(stockLocations.tenantId, session.tid)))
        .limit(1);

      if (!toLoc) {
        return fail("NOT_FOUND", "Location di destinazione non trovata", 404, {
          durationMs: performance.now() - started,
        });
      }
    }

    // Verifica disponibilità per transfer e adjust negativo
    if (reason === "transfer" || (reason === "adjust" && fromLocationId)) {
      const [balance] = await db
        .select({ qty: stockBalances.qty })
        .from(stockBalances)
        .where(
          and(
            eq(stockBalances.tenantId, session.tid),
            eq(stockBalances.productId, productId),
            eq(stockBalances.locationId, fromLocationId!)
          )
        )
        .limit(1);

      const currentQty = balance ? parseFloat(balance.qty) : 0;
      if (currentQty < qty) {
        return fail(
          "INSUFFICIENT_STOCK",
          `Giacenza insufficiente: disponibile ${currentQty}, richiesto ${qty}`,
          400,
          { durationMs: performance.now() - started }
        );
      }
    }

    // Transazione: crea movimento e aggiorna giacenze
    const result = await db.transaction(async (tx) => {
      // 1. Crea movimento
      const [move] = await tx
        .insert(stockMoves)
        .values({
          tenantId: session.tid,
          productId: productId,
          fromLocationId: fromLocationId || null,
          toLocationId: toLocationId || null,
          qty: qty.toString(),
          reason: reason,
          note: note || null,
          createdByUserId: session.id,
        })
        .returning({
          id: stockMoves.id,
          createdAt: stockMoves.createdAt,
        });

      // 2. Aggiorna giacenze
      const now = new Date();

      // Se c'è fromLocationId: decrementa
      if (fromLocationId) {
        await tx
          .insert(stockBalances)
          .values({
            tenantId: session.tid,
            productId: productId,
            locationId: fromLocationId,
            qty: sql`COALESCE((SELECT qty FROM ${stockBalances} WHERE ${stockBalances.productId} = ${productId} AND ${stockBalances.locationId} = ${fromLocationId} AND ${stockBalances.tenantId} = ${session.tid}), 0)::numeric - ${qty}::numeric`,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [stockBalances.productId, stockBalances.locationId],
            set: {
              qty: sql`${stockBalances.qty} - ${qty}::numeric`,
              updatedAt: now,
            },
          });
      }

      // Se c'è toLocationId: incrementa
      if (toLocationId) {
        await tx
          .insert(stockBalances)
          .values({
            tenantId: session.tid,
            productId: productId,
            locationId: toLocationId,
            qty: sql`COALESCE((SELECT qty FROM ${stockBalances} WHERE ${stockBalances.productId} = ${productId} AND ${stockBalances.locationId} = ${toLocationId} AND ${stockBalances.tenantId} = ${session.tid}), 0)::numeric + ${qty}::numeric`,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [stockBalances.productId, stockBalances.locationId],
            set: {
              qty: sql`${stockBalances.qty} + ${qty}::numeric`,
              updatedAt: now,
            },
          });
      }

      return move;
    });

    return respond(
      {
        move: {
          id: result.id,
          createdAt: toIsoDate(result.createdAt) ?? null,
        },
      },
      201,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/MOVES] POST error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante la creazione del movimento", 500, {
      durationMs: performance.now() - started,
    });
  }
}
