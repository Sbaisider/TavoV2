// src/app/api/console/bars/[id]/route.ts
/*
PATCH /api/console/bars/[id] - Aggiorna bar. Body: { name?: string, active?: boolean }
Risposta: { ok, data: { bar }, requestId }
*/
import { readSession } from "@/lib/auth";
import { respond, fail, toIsoDate } from "@/app/api/utils/errors";
import { updateBar, getBar } from "@/services/bars.service";
import { z } from "zod";

const UpdateBarSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  active: z.boolean().optional(),
}).refine((d) => Object.keys(d).length > 0, { message: "Almeno un campo richiesto" });

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    }
    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const validation = UpdateBarSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0]?.message ?? "Dati non validi", 400, { durationMs: performance.now() - started });
    }

    const bar = await updateBar(session.tid, id, validation.data);
    if (!bar) {
      return fail("NOT_FOUND", "Bar non trovato", 404, { durationMs: performance.now() - started });
    }

    return respond(
      { bar: { id: bar.id, name: bar.name, type: bar.type, active: bar.active, createdAt: toIsoDate(bar.createdAt) } },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/BARS] PATCH error:", e);
    return fail("SERVER_ERROR", "Errore durante l'aggiornamento del bar", 500, { durationMs: performance.now() - started });
  }
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    }
    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });
    }

    const { id } = await params;
    const bar = await getBar(session.tid, id);
    if (!bar) {
      return fail("NOT_FOUND", "Bar non trovato", 404, { durationMs: performance.now() - started });
    }

    return respond(
      { bar: { id: bar.id, name: bar.name, type: bar.type, active: bar.active, createdAt: toIsoDate(bar.createdAt) } },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/BARS] GET error:", e);
    return fail("SERVER_ERROR", "Errore durante il caricamento del bar", 500, { durationMs: performance.now() - started });
  }
}
