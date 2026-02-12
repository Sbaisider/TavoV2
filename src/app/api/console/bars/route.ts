// src/app/api/console/bars/route.ts
/*
GET /api/console/bars - Lista bar (stock_locations type=bar). ?includeInactive=true
POST /api/console/bars - Crea bar. Body: { name: string }
Risposta: { ok, data, requestId }
*/
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { listBars, createBar } from "@/services/bars.service";
import { z } from "zod";

const CreateBarSchema = z.object({
  name: z.string().min(1, "Nome bar richiesto").max(200),
});

function toIso(d: Date | string | null | undefined): string | null {
  if (d == null) return null;
  if (typeof d === "string") return d;
  return typeof (d as Date).toISOString === "function" ? (d as Date).toISOString() : null;
}

export async function GET(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    }
    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });
    }

    const url = new URL(req.url);
    const includeInactive = url.searchParams.get("includeInactive") === "true";
    const bars = await listBars(session.tid, includeInactive);

    return respond(
      { bars: bars.map((b) => ({ id: b.id, name: b.name, type: b.type, active: b.active, createdAt: toIsoDate(b.createdAt) })) },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/BARS] GET error:", e);
    return fail("SERVER_ERROR", "Errore durante il caricamento dei bar", 500, { durationMs: performance.now() - started });
  }
}

export async function POST(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    }
    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });
    }

    const body = await req.json().catch(() => ({}));
    const validation = CreateBarSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0]?.message ?? "Dati non validi", 400, { durationMs: performance.now() - started });
    }

    const bar = await createBar(session.tid, validation.data.name);
    return respond(
      { bar: { id: bar.id, name: bar.name, type: bar.type, active: bar.active, createdAt: toIsoDate(bar.createdAt) } },
      201,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/BARS] POST error:", e);
    return fail("SERVER_ERROR", "Errore durante la creazione del bar", 500, { durationMs: performance.now() - started });
  }
}
