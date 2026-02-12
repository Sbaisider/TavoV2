// src/app/api/console/magazzino/stock/route.ts
/*
GET /api/console/magazzino/stock - Lista giacenze per location con filtri
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { stockBalances, products, stockLocations } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";

export async function GET(req: Request) {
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

    const { searchParams } = new URL(req.url);
    const locationId = searchParams.get("locationId");
    const productId = searchParams.get("productId");

    // Query giacenze con join a prodotti e locations
    let query = db
      .select({
        id: stockBalances.id,
        productId: stockBalances.productId,
        locationId: stockBalances.locationId,
        qty: stockBalances.qty,
        updatedAt: stockBalances.updatedAt,
        product: {
          id: products.id,
          name: products.name,
          sku: products.sku,
          unit: products.unit,
          category: products.category,
          barcode: products.barcode,
          active: products.active,
        },
        location: {
          id: stockLocations.id,
          name: stockLocations.name,
          type: stockLocations.type,
        },
      })
      .from(stockBalances)
      .innerJoin(products, eq(stockBalances.productId, products.id))
      .innerJoin(stockLocations, eq(stockBalances.locationId, stockLocations.id))
      .where(eq(stockBalances.tenantId, session.tid));

    // Filtro per location
    if (locationId) {
      query = query.where(and(eq(stockBalances.tenantId, session.tid), eq(stockBalances.locationId, locationId)));
    }

    // Filtro per prodotto
    if (productId) {
      query = query.where(and(eq(stockBalances.tenantId, session.tid), eq(stockBalances.productId, productId)));
    }

    const balances = await query.orderBy(stockBalances.updatedAt);

    return respond(
      {
        balances: balances.map((b) => ({
          id: b.id,
          productId: b.productId,
          locationId: b.locationId,
          qty: parseFloat(b.qty),
          updatedAt: toIsoDate(b.updatedAt) ?? null,
          product: {
            id: b.product.id,
            name: b.product.name,
            sku: b.product.sku || null,
            unit: b.product.unit,
            category: b.product.category || null,
            barcode: b.product.barcode || null,
            active: b.product.active,
          },
          location: {
            id: b.location.id,
            name: b.location.name,
            type: b.location.type,
          },
        })),
      },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/STOCK] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il caricamento delle giacenze", 500, {
      durationMs: performance.now() - started,
    });
  }
}
