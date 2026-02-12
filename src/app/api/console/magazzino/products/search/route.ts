// src/app/api/console/magazzino/products/search/route.ts
/*
GET /api/console/magazzino/products/search?q=...&limit=...

Risposta: { ok, data: { products: [{ id, name, unit }] }, requestId }
Per typeahead veloce; multi-tenant.
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { products } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";
import { z } from "zod";
import { matchCandidates } from "@/lib/productMatch";

const SearchParamsSchema = z.object({
  q: z.string().optional().default(""),
  limit: z.coerce.number().int().min(1).max(50).optional().default(15),
});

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
    const params = SearchParamsSchema.safeParse({
      q: url.searchParams.get("q") ?? "",
      limit: url.searchParams.get("limit"),
    });
    const { q, limit } = params.success ? params.data : { q: "", limit: 15 };

    const list = await db
      .select({ id: products.id, name: products.name, unit: products.unit })
      .from(products)
      .where(and(eq(products.tenantId, session.tid), eq(products.active, true)))
      .orderBy(products.name);

    const items = list.map((p) => ({ id: p.id, name: p.name, unit: p.unit }));

    let result: { id: string; name: string; unit: string }[];
    if (q.trim()) {
      const candidates = matchCandidates(q.trim(), items);
      result = candidates.map((c) => {
        const p = items.find((x) => x.id === c.productId)!;
        return { id: p.id, name: p.name, unit: p.unit };
      });
    } else {
      result = items.slice(0, limit);
    }

    return respond(
      { products: result.slice(0, limit) },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/PRODUCTS/SEARCH] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante la ricerca prodotti", 500, {
      durationMs: performance.now() - started,
    });
  }
}
