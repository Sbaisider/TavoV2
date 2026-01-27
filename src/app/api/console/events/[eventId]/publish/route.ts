// src/app/api/console/events/[eventId]/publish/route.ts
/*
POST /api/console/events/[eventId]/publish - Pubblica un evento draft
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { events } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { respond, fail, HttpError } from "@/app/api/utils/errors";

// Verifica se una stringa è un UUID valido
function isUuid(value: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ eventId: string }> }
) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    const { eventId } = await params;

    // Valida UUID
    if (!isUuid(eventId)) {
      return fail("BAD_REQUEST", "Invalid eventId", 400);
    }

    // Verifica che l'evento appartenga al tenant selezionato
    const [event] = await db
      .select({
        id: events.id,
        status: events.status,
      })
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.tenantId, session.tid)))
      .limit(1);

    if (!event) {
      return fail("NOT_FOUND", "Evento non trovato", 404);
    }

    // Aggiorna status a published
    const [updated] = await db
      .update(events)
      .set({ status: "published" })
      .where(eq(events.id, eventId))
      .returning({
        id: events.id,
        name: events.name,
        title: events.title,
        status: events.status,
        date: events.date,
        startAt: events.startAt,
        endAt: events.endAt,
        notes: events.notes,
        description: events.description,
        eventType: events.eventType,
        coverImage: events.coverImage,
        options: events.options,
      });

    return respond({
      event: {
        id: updated.id,
        name: updated.name || updated.title || "",
        status: updated.status,
        date: updated.date ? updated.date.toISOString() : null,
        startAt: updated.startAt ? updated.startAt.toISOString() : null,
        endAt: updated.endAt ? updated.endAt.toISOString() : null,
        notes: updated.notes || null,
        description: updated.description || null,
        eventType: updated.eventType || null,
        coverImage: updated.coverImage || null,
        options: updated.options || null,
      },
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/EVENTS/PUBLISH] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante la pubblicazione dell'evento", 500);
  }
}
