// src/app/api/console/magazzino/dashboard/route.ts
/*
GET /api/console/magazzino/dashboard?locationId=

Output:
{
  ok: true,
  data: {
    locations: [{ id, name, type }],
    selectedLocationId,
    stock: [{ productId, name, unit, qty }],
    recentMoves: [{
      id, createdAt, type, fromName, toName, productName, qty
    }],
  },
  requestId,
  durationMs? // solo in dev
}
*/

import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { barProductAssortment, stockBalances, stockLocations, stockMoves, products } from "@/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";

const DEFAULT_LOCATIONS: { name: string; type: "warehouse" | "bar" }[] = [
  { name: "Magazzino Centrale", type: "warehouse" },
  { name: "BAR_MAIN", type: "bar" },
  { name: "BAR_MUSA", type: "bar" },
  { name: "BAR_TOKYO", type: "bar" },
];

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

    const url = new URL(req.url);
    const requestedLocationId = url.searchParams.get("locationId");

    // 0) Init idempotente (evita fetch extra dal client)
    try {
      const names = DEFAULT_LOCATIONS.map((l) => l.name);
      const existing = await db
        .select({ id: stockLocations.id, name: stockLocations.name })
        .from(stockLocations)
        .where(and(eq(stockLocations.tenantId, session.tid), inArray(stockLocations.name, names)));
      const existingNames = new Set(existing.map((r) => r.name));
      const toCreate = DEFAULT_LOCATIONS.filter((l) => !existingNames.has(l.name));
      for (const loc of toCreate) {
        await db.insert(stockLocations).values({
          tenantId: session.tid,
          name: loc.name,
          type: loc.type,
        });
      }
    } catch {
      // non bloccare la dashboard se init fallisce (es. colonne non ancora migrate)
    }

    // 1) Carica tutte le locations del tenant; ordine: warehouse prima, poi bar, poi nome
    const locationsRows = await db
      .select({
        id: stockLocations.id,
        name: stockLocations.name,
        type: stockLocations.type,
      })
      .from(stockLocations)
      .where(eq(stockLocations.tenantId, session.tid))
      .orderBy(stockLocations.name);

    const locations = [...locationsRows].sort((a, b) => {
      if (a.type === "warehouse" && b.type !== "warehouse") return -1;
      if (a.type !== "warehouse" && b.type === "warehouse") return 1;
      return (a.name ?? "").localeCompare(b.name ?? "");
    }).map((l) => ({ id: l.id, name: l.name, type: l.type }));

    const locationIds = locations.map((l) => l.id);

    // Determina selectedLocationId
    let selectedLocationId: string | null = null;
    if (requestedLocationId && locationIds.includes(requestedLocationId)) {
      selectedLocationId = requestedLocationId;
    } else if (locationIds.length > 0) {
      selectedLocationId = locationIds[0];
    }

    // 2) Stock per location selezionata
    let stock: Array<{ productId: string; name: string; unit: string; qty: number }> = [];

    if (selectedLocationId) {
      const stockRows = await db
        .select({
          productId: stockBalances.productId,
          name: products.name,
          unit: products.unit,
          qty: stockBalances.qty,
        })
        .from(stockBalances)
        .innerJoin(products, eq(stockBalances.productId, products.id))
        .where(
          and(
            eq(stockBalances.tenantId, session.tid),
            eq(stockBalances.locationId, selectedLocationId)
          )
        )
        .orderBy(products.name);

      stock = stockRows.map((row) => ({
        productId: row.productId,
        name: row.name,
        unit: row.unit,
        qty: parseFloat(row.qty),
      }));
    }

    // 3) Ultimi movimenti (limit 10) – query raw per due join sulla stessa tabella (from/to location)
    const locationFilter = selectedLocationId
      ? sql`AND (sm.from_location_id = ${selectedLocationId} OR sm.to_location_id = ${selectedLocationId})`
      : sql``;
    const recentMovesExec = await db.execute(sql`
      SELECT
        sm.id,
        sm.created_at as "createdAt",
        sm.reason,
        sm.qty::text as qty,
        p.name as "productName",
        fl.name as "fromName",
        tl.name as "toName"
      FROM stock_moves sm
      INNER JOIN products p ON sm.product_id = p.id
      LEFT JOIN stock_locations fl ON sm.from_location_id = fl.id
      LEFT JOIN stock_locations tl ON sm.to_location_id = tl.id
      WHERE sm.tenant_id = ${session.tid}
      ${locationFilter}
      ORDER BY sm.created_at DESC
      LIMIT 10
    `);
    const rows = Array.isArray(recentMovesExec) ? recentMovesExec : (recentMovesExec as { rows?: unknown[] })?.rows ?? [];
    const recentMoves = (rows as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      createdAt: row.createdAt ? new Date(row.createdAt as string).toISOString() : null,
      type: row.reason as string,
      productName: row.productName as string,
      fromName: (row.fromName as string) || null,
      toName: (row.toName as string) || null,
      qty: parseFloat(row.qty as string),
    }));

    // 4) Products per typeahead (solo campi minimi, niente refetch su keypress)
    const productsRows = await db
      .select({ id: products.id, name: products.name, unit: products.unit, category: products.category })
      .from(products)
      .where(and(eq(products.tenantId, session.tid), eq(products.active, true)))
      .orderBy(products.name);

    // 5) Assortimenti bar (per filtro in fast mode). Se tabella mancante → {}.
    let barAssortmentByBarId: Record<string, string[]> = {};
    try {
      const barIds = locations.filter((l) => l.type === "bar").map((l) => l.id);
      if (barIds.length > 0) {
        const assRows = await db
          .select({
            barLocationId: barProductAssortment.barLocationId,
            productId: barProductAssortment.productId,
          })
          .from(barProductAssortment)
          .where(and(eq(barProductAssortment.tenantId, session.tid), inArray(barProductAssortment.barLocationId, barIds)));

        for (const r of assRows) {
          const k = r.barLocationId;
          if (!barAssortmentByBarId[k]) barAssortmentByBarId[k] = [];
          barAssortmentByBarId[k].push(r.productId);
        }
      }
    } catch {
      barAssortmentByBarId = {};
    }

    return respond(
      {
        locations,
        selectedLocationId,
        stock,
        recentMoves,
        products: productsRows.map((p) => ({
          id: p.id,
          name: p.name,
          unit: p.unit,
          category: p.category ?? null,
        })),
        barAssortmentByBarId,
      },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/DASHBOARD] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il caricamento della dashboard magazzino", 500, {
      durationMs: performance.now() - started,
    });
  }
}

