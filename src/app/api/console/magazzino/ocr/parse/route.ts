// src/app/api/console/magazzino/ocr/parse/route.ts
/*
POST /api/console/magazzino/ocr/parse

Accetta { text?: string }. Ritorna righe con qty (da parseLineQty) e candidates (matchCandidates).
Risposta: { ok, data: { lines: [{ raw, qty, unitGuess?, candidates: [{ productId, name, score }] }] }, requestId }
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { products } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";
import { parseLineQty, matchCandidates } from "@/lib/productMatch";
import { z } from "zod";

const ParseSchema = z.object({
  text: z.string().optional().default(""),
});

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
    const validation = ParseSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", "Dati non validi", 400, {
        durationMs: performance.now() - started,
      });
    }

    const { text } = validation.data;

    const productList = await db
      .select({ id: products.id, name: products.name })
      .from(products)
      .where(and(eq(products.tenantId, session.tid), eq(products.active, true)));
    const productsForMatch = productList.map((p) => ({ id: p.id, name: p.name }));

    type LineOut = { raw: string; qty: number; unitGuess?: string; candidates: { productId: string; name: string; score: number }[] };
    const lines: LineOut[] = [];

    if (text.trim()) {
      const parts = text.trim().split(/\n+/).filter((p) => p.trim());
      for (const line of parts) {
        const parsed = parseLineQty(line);
        const raw = line.trim();
        const candidates = matchCandidates(raw, productsForMatch);
        lines.push({
          raw,
          qty: parsed.qty,
          unitGuess: parsed.unitGuess,
          candidates: candidates.slice(0, 8).map((c) => ({ productId: c.productId, name: c.name, score: c.score })),
        });
      }
    } else {
      lines.push({
        raw: "Riga esempio (incolla testo bolla)",
        qty: 1,
        candidates: productsForMatch.slice(0, 5).map((p) => ({ productId: p.id, name: p.name, score: 0 })),
      });
    }

    return respond(
      { lines },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/OCR/PARSE] POST error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il parse OCR", 500, {
      durationMs: performance.now() - started,
    });
  }
}
