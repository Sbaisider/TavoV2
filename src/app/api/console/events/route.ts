// src/app/api/console/events/route.ts
/*
GET /api/console/events - Lista eventi del tenant selezionato
POST /api/console/events - Crea nuovo evento draft
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { events } from "@/db/schema";
import { eq, asc, sql } from "drizzle-orm";
import { z } from "zod";
import { respond, fail, HttpError } from "@/app/api/utils/errors";

const EventTypeEnum = z.enum(["disco", "live", "dinner", "private", "dj set", "other"]);

// Schema per options (struttura estendibile)
const OptionsSchema = z.object({
  services: z.object({
    navetta: z.object({
      enabled: z.boolean().optional(),
      notes: z.string().optional(),
    }).optional(),
    guardaroba: z.boolean().optional(),
    areaFumatori: z.boolean().optional(),
    tavoliVIP: z.boolean().optional(),
  }).optional(),
  target: z.object({
    dressCode: z.string().optional(),
    etaMinima: z.number().int().min(0).max(100).optional(),
    ingressoUomo: z.boolean().optional(),
    ingressoDonna: z.boolean().optional(),
  }).optional(),
  internal: z.object({
    noteStaff: z.string().optional(),
    alertOperativi: z.array(z.string()).optional(),
  }).optional(),
}).optional();

const CreateEventSchema = z
  .object({
    name: z.string().min(1, "Nome evento richiesto").optional(),
    title: z.string().min(1, "Nome evento richiesto").optional(),
    date: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).optional(), // ISO o datetime-local (retrocompatibilità)
    startAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).optional(), // Nuovo campo
    endAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).optional(),
    notes: z.string().optional(),
    description: z.string().max(2000, "Descrizione massimo 2000 caratteri").optional(),
    eventType: EventTypeEnum.optional(),
    coverImage: z.string().url().optional().or(z.literal("")),
    status: z.enum(["draft", "published", "scheduled"]).optional().default("draft"),
    options: OptionsSchema,
  })
  .refine((data) => data.name || data.title, {
    message: "Nome evento richiesto (name o title)",
    path: ["name"],
  })
  .refine((data) => data.startAt || data.date, {
    message: "Data inizio richiesta (startAt o date)",
    path: ["startAt"],
  })
  .refine(
    (data) => {
      if (!data.endAt) return true; // endAt è opzionale
      const startValue = data.startAt || data.date;
      if (!startValue) return true; // già validato sopra
      const start = new Date(startValue);
      const end = new Date(data.endAt);
      return !isNaN(start.getTime()) && !isNaN(end.getTime()) && end > start;
    },
    {
      message: "Data fine deve essere successiva alla data inizio",
      path: ["endAt"],
    }
  );

export async function GET() {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    // Lista eventi del tenant, ordinati per startAt ASC (o date come fallback)
    const eventsList = await db
      .select({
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
      })
      .from(events)
      .where(eq(events.tenantId, session.tid))
      .orderBy(asc(sql`COALESCE(${events.startAt}, ${events.date})`)); // Ordina per startAt se presente, altrimenti date

    // Log dev-only
    if (process.env.NODE_ENV === "development") {
      console.debug("[CONSOLE/EVENTS] GET:", {
        sessionTid: session.tid,
        count: eventsList.length,
        firstEvent: eventsList[0] ? {
          id: eventsList[0].id,
          status: eventsList[0].status,
          name: eventsList[0].name,
          title: eventsList[0].title,
        } : null,
      });
    }

    return respond({
      events: eventsList.map((e) => ({
        id: e.id,
        name: e.name || e.title || "", // Mappa title come name per compatibilità frontend
        title: e.title || e.name || null, // Include anche title per robustezza
        status: e.status,
        date: e.date ? e.date.toISOString() : null,
        startAt: e.startAt ? e.startAt.toISOString() : null,
        endAt: e.endAt ? e.endAt.toISOString() : null,
        notes: e.notes || null,
        description: e.description || null,
        eventType: e.eventType || null,
        coverImage: e.coverImage || null,
        options: e.options || null,
      })),
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/EVENTS] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il recupero degli eventi", 500);
  }
}

export async function POST(req: Request) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    const body = await req.json().catch(() => ({}));
    const validation = CreateEventSchema.safeParse(body);

    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400);
    }

    const {
      name,
      title,
      date: dateInput,
      startAt: startAtInput,
      endAt: endAtInput,
      notes,
      description,
      eventType,
      coverImage,
      status,
      options,
    } = validation.data;

    // Determina title: usa title se presente, altrimenti name (già validato da Zod)
    const eventTitle = title ?? name!;

    // Determina startAt: usa startAt se presente, altrimenti date (già validato da Zod)
    const startAtValue = startAtInput || dateInput!;
    const startAtObj = new Date(startAtValue);
    if (isNaN(startAtObj.getTime())) {
      return fail("VALIDATION_ERROR", "Data inizio non valida", 400);
    }

    // endAt opzionale (già validato da Zod se presente)
    let endAtObj: Date | null = null;
    if (endAtInput) {
      endAtObj = new Date(endAtInput);
      if (isNaN(endAtObj.getTime())) {
        return fail("VALIDATION_ERROR", "Data fine non valida", 400);
      }
      // Validazione endAt > startAt già fatta da Zod, ma doppio check per sicurezza
      if (endAtObj <= startAtObj) {
        return fail("VALIDATION_ERROR", "Data fine deve essere successiva alla data inizio", 400);
      }
    }

    // Crea evento draft
    const [newEvent] = await db
      .insert(events)
      .values({
        tenantId: session.tid,
        name: eventTitle,
        title: eventTitle, // DB richiede title NOT NULL
        status: status || "draft",
        date: startAtObj, // Mantenuto per retrocompatibilità
        startAt: startAtObj,
        endAt: endAtObj,
        notes: notes || null,
        description: description || null,
        eventType: eventType || null,
        coverImage: coverImage || null,
        options: options || null,
      })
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

    return respond(
      {
        event: {
          id: newEvent.id,
          name: newEvent.name || newEvent.title || "", // Mappa title come name per compatibilità frontend
          status: newEvent.status,
          date: newEvent.date ? newEvent.date.toISOString() : null,
          startAt: newEvent.startAt ? newEvent.startAt.toISOString() : null,
          endAt: newEvent.endAt ? newEvent.endAt.toISOString() : null,
          notes: newEvent.notes || null,
          description: newEvent.description || null,
          eventType: newEvent.eventType || null,
          coverImage: newEvent.coverImage || null,
          options: newEvent.options || null,
        },
      },
      201
    );
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/EVENTS] POST error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante la creazione dell'evento", 500);
  }
}
