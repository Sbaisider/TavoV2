// src/app/api/console/magazzino/moves/list/route.ts
/*
GET /api/console/magazzino/moves/list - Lista ultimi movimenti
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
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
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    const productId = searchParams.get("productId");
    const locationId = searchParams.get("locationId");
    const type = searchParams.get("type"); // "LOAD" = carichi (from_location_id IS NULL)

    // Query con SQL raw per gestire due left join sulla stessa tabella
    const movesResult = await db.execute(sql`
      SELECT 
        sm.id,
        sm.product_id as "productId",
        sm.from_location_id as "fromLocationId",
        sm.to_location_id as "toLocationId",
        sm.qty::text as qty,
        sm.reason,
        sm.note,
        sm.created_at as "createdAt",
        sm.created_by_user_id as "createdByUserId",
        p.id as "pId",
        p.name as "productName",
        p.unit as "productUnit",
        fl.id as "flId",
        fl.name as "fromLocationName",
        tl.id as "tlId",
        tl.name as "toLocationName",
        u.id as "createdById",
        u.username as "createdByUsername"
      FROM stock_moves sm
      INNER JOIN products p ON sm.product_id = p.id
      LEFT JOIN stock_locations fl ON sm.from_location_id = fl.id
      LEFT JOIN stock_locations tl ON sm.to_location_id = tl.id
      LEFT JOIN users u ON sm.created_by_user_id = u.id
      WHERE sm.tenant_id = ${session.tid}
      ${productId ? sql`AND sm.product_id = ${productId}` : sql``}
      ${locationId ? sql`AND (sm.from_location_id = ${locationId} OR sm.to_location_id = ${locationId})` : sql``}
      ${type === "LOAD" ? sql`AND sm.from_location_id IS NULL AND sm.to_location_id IS NOT NULL` : sql``}
      ORDER BY sm.created_at DESC
      LIMIT ${limit}
    `);

    const moves = movesResult.rows as any[];

    return respond(
      {
        moves: moves.map((row: any) => ({
          id: row.id,
          productId: row.productId,
          fromLocationId: row.fromLocationId || null,
          toLocationId: row.toLocationId || null,
          qty: parseFloat(row.qty),
          reason: row.reason,
          note: row.note || null,
          createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
          createdBy: row.createdById
            ? {
                id: row.createdById,
                username: row.createdByUsername,
              }
            : null,
          product: {
            id: row.pId,
            name: row.productName,
            unit: row.productUnit,
          },
          fromLocation: row.flId
            ? {
                id: row.flId,
                name: row.fromLocationName,
              }
            : null,
          toLocation: row.tlId
            ? {
                id: row.tlId,
                name: row.toLocationName,
              }
            : null,
        })),
      },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/MOVES/LIST] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il caricamento dei movimenti", 500, {
      durationMs: performance.now() - started,
    });
  }
}
