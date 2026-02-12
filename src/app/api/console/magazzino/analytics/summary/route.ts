// GET /api/console/magazzino/analytics/summary?mode=period|document|load&from=&to=&seasonId=&docId=&moveId=
// Totals from purchase_docs + purchase_lines (doc_date filtering for period; seasonId overrides from/to).
// mode=load: moveId -> resolve purchase_doc_id from stock_moves, then purchase_lines for spend/refund/net.
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import {
  getSpendSummary,
  getSpendSummaryByDocument,
  getSpendSummaryByLoad,
} from "@/services/analytics.service";
import { z } from "zod";

const QuerySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("period"),
    from: z.string().optional(),
    to: z.string().optional(),
    seasonId: z.string().uuid().optional().nullable(),
  }),
  z.object({
    mode: z.literal("document"),
    docId: z.string().uuid(),
  }),
  z.object({
    mode: z.literal("load"),
    moveId: z.string().uuid(),
  }),
]);

export async function GET(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode") ?? "period";
    const fromStr = searchParams.get("from");
    const toStr = searchParams.get("to");
    const seasonId = searchParams.get("seasonId") ?? undefined;
    const docId = searchParams.get("docId") ?? undefined;
    const moveId = searchParams.get("moveId") ?? undefined;

    const parsed = QuerySchema.safeParse({
      mode,
      from: fromStr ?? undefined,
      to: toStr ?? undefined,
      seasonId: seasonId || undefined,
      docId: docId || undefined,
      moveId: moveId || undefined,
    });

    if (!parsed.success) {
      return fail("VALIDATION_ERROR", parsed.error.errors[0]?.message ?? "Parametri non validi", 400, { durationMs: performance.now() - started });
    }

    const q = parsed.data;
    let summary: { spendTotalCents: number; refundTotalCents: number; netTotalCents: number; docCount: number; lineCount: number } | null = null;

    if (q.mode === "period") {
      const from = q.from ? new Date(q.from) : new Date(new Date().getFullYear(), 0, 1);
      const to = q.to ? new Date(q.to) : new Date();
      if (isNaN(from.getTime()) || isNaN(to.getTime())) {
        return fail("VALIDATION_ERROR", "Date non valide (from, to)", 400, { durationMs: performance.now() - started });
      }
      summary = await getSpendSummary(session.tid, { from, to, seasonId: q.seasonId ?? undefined });
    } else if (q.mode === "document") {
      summary = await getSpendSummaryByDocument(session.tid, q.docId);
      if (!summary) return fail("NOT_FOUND", "Documento non trovato", 404, { durationMs: performance.now() - started });
    } else {
      summary = await getSpendSummaryByLoad(session.tid, q.moveId);
      if (!summary) return fail("NOT_FOUND", "Movimento LOAD non trovato", 404, { durationMs: performance.now() - started });
    }

    return respond(
      {
        spendTotalCents: summary.spendTotalCents,
        refundTotalCents: summary.refundTotalCents,
        netTotalCents: summary.netTotalCents,
        docCount: summary.docCount,
        lineCount: summary.lineCount,
      },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/MAGAZZINO/ANALYTICS/SUMMARY] GET error:", e);
    return fail("SERVER_ERROR", "Errore analytics", 500, { durationMs: performance.now() - started });
  }
}
