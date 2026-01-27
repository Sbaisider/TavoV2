// src/app/api/console/events/[eventId]/route.ts
/*
GET /api/console/events/[eventId] - Recupera un evento singolo
PATCH /api/console/events/[eventId] - Aggiorna un evento
DELETE /api/console/events/[eventId] - Elimina un evento
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { events, tenants } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { respond, fail, HttpError } from "@/app/api/utils/errors";
import { getUserTenantRoles } from "@/lib/tenantRoles";
import {
  defaultPrOptions,
  getTenantPrDefaults,
  createPrOptionsFromTenantDefaults,
} from "@/lib/eventOptions";
import { normalizeTicketTypes } from "@/lib/ticketTypes";

// Verifica se una stringa è un UUID valido
function isUuid(value: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
}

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
}).optional().nullable();

const UpdateEventSchema = z
  .object({
    name: z.string().min(1, "Nome evento richiesto").optional(),
    title: z.string().min(1, "Nome evento richiesto").optional(),
    date: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).optional(), // Retrocompatibilità
    startAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).optional(),
    endAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).optional().nullable(),
    notes: z.string().optional().nullable(),
    description: z.string().max(2000, "Descrizione massimo 2000 caratteri").optional().nullable(),
    eventType: EventTypeEnum.optional().nullable(),
    coverImage: z.string().url().optional().nullable().or(z.literal("")),
    status: z.enum(["draft", "published", "scheduled"]).optional(),
    options: OptionsSchema,
  })
  .refine(
    (data) => {
      // Se endAt è fornito, deve essere dopo startAt (se fornito) o dopo la data esistente
      if (!data.endAt || data.endAt === null) return true;
      const startValue = data.startAt || data.date;
      if (!startValue) return true; // Validazione cross-field gestita dopo
      const start = new Date(startValue);
      const end = new Date(data.endAt);
      return !isNaN(start.getTime()) && !isNaN(end.getTime()) && end > start;
    },
    {
      message: "Data fine deve essere successiva alla data inizio",
      path: ["endAt"],
    }
  );

async function verifyEventOwnership(eventId: string, tenantId: string) {
  const [event] = await db
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.tenantId, tenantId)))
    .limit(1);
  return event;
}

export async function GET(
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

    if (!isUuid(eventId)) {
      return fail("BAD_REQUEST", "Invalid eventId", 400);
    }

    // Verifica ownership e recupera evento completo
    const [event] = await db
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
      .where(and(eq(events.id, eventId), eq(events.tenantId, session.tid)))
      .limit(1);

    if (!event) {
      return fail("NOT_FOUND", "Evento non trovato", 404);
    }

    // Parsa options come JSON (già è JSONB, ma assicuriamoci che sia un oggetto)
    let options = event.options;
    if (typeof options === "string") {
      try {
        options = JSON.parse(options);
      } catch {
        options = {};
      }
    }
    if (!options || typeof options !== "object") {
      options = {};
    }

    // Assicura che options.pr esista, se mancante usa i default del tenant
    if (!options.pr || typeof options.pr !== "object") {
      let prOptions = defaultPrOptions(); // Default globale come fallback

      try {
        // Prova a caricare i default PR del tenant (se la colonna options esiste)
        const [tenant] = await db
          .select({ options: tenants.options })
          .from(tenants)
          .where(eq(tenants.id, session.tid))
          .limit(1);

        if (tenant?.options) {
          const tenantDefaults = getTenantPrDefaults(tenant.options);
          prOptions = createPrOptionsFromTenantDefaults(tenantDefaults);
        }
      } catch (e: any) {
        // Se la colonna options non esiste o c'è un errore, usa i default globali
        if (process.env.NODE_ENV === "development") {
          console.warn("[CONSOLE/EVENTS/GET] Tenant options column may not exist, using global defaults:", e.message);
        }
        // prOptions rimane defaultPrOptions()
      }

      options = {
        ...options,
        pr: prOptions,
      };
    }

    // Ottieni ruoli del viewer
    const viewerRoles = await getUserTenantRoles(db, session.tid, session.id);

    // Normalizza ticket types aggiungendo canali default se mancanti (migrazione soft)
    if (options.tickets && Array.isArray(options.tickets)) {
      options.tickets = normalizeTicketTypes(options.tickets);
    }

    return respond({
      event: {
        id: event.id,
        name: event.name || event.title || "",
        status: event.status,
        date: event.date ? event.date.toISOString() : null,
        startAt: event.startAt ? event.startAt.toISOString() : null,
        endAt: event.endAt ? event.endAt.toISOString() : null,
        notes: event.notes || null,
        description: event.description || null,
        eventType: event.eventType || null,
        coverImage: event.coverImage || null,
        options: options, // Options parsato come JSON con pr garantito e tickets normalizzati
      },
      viewer: {
        isOwner: viewerRoles.isOwner,
        isAdmin: viewerRoles.isAdmin,
        isManager: viewerRoles.isManager,
        isPR: viewerRoles.isPR,
        isStaff: viewerRoles.isStaff,
      },
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/EVENTS/GET] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il recupero dell'evento", 500);
  }
}

export async function PATCH(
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

    if (!isUuid(eventId)) {
      return fail("BAD_REQUEST", "Invalid eventId", 400);
    }

    // Verifica ownership
    const event = await verifyEventOwnership(eventId, session.tid);
    if (!event) {
      return fail("NOT_FOUND", "Evento non trovato", 404);
    }

    const body = await req.json().catch(() => ({}));
    const validation = UpdateEventSchema.safeParse(body);

    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400);
    }

    const updateData: {
      name?: string;
      title?: string;
      date?: Date;
      startAt?: Date;
      endAt?: Date | null;
      notes?: string | null;
      description?: string | null;
      eventType?: string | null;
      coverImage?: string | null;
      status?: string;
      options?: any;
    } = {};

    // Gestione name/title: se arriva title o name, aggiorna entrambi per coerenza
    if (validation.data.title || validation.data.name) {
      const eventTitle = validation.data.title ?? validation.data.name;
      updateData.name = eventTitle;
      updateData.title = eventTitle; // DB richiede title NOT NULL
    }

    // Gestione date: supporta sia date (retrocompatibilità) che startAt
    if (validation.data.date || validation.data.startAt) {
      const dateValue = validation.data.startAt || validation.data.date;
      if (dateValue) {
        const dateObj = new Date(dateValue);
        if (isNaN(dateObj.getTime())) {
          return fail("VALIDATION_ERROR", "Data non valida", 400);
        }
        updateData.date = dateObj; // Retrocompatibilità
        updateData.startAt = dateObj;
      }
    }

    if (validation.data.endAt !== undefined) {
      if (validation.data.endAt) {
        const endAtObj = new Date(validation.data.endAt);
        if (isNaN(endAtObj.getTime())) {
          return fail("VALIDATION_ERROR", "Data fine non valida", 400);
        }
        // Verifica che endAt sia dopo startAt
        const startAtToCheck = updateData.startAt;
        if (startAtToCheck) {
          if (endAtObj <= startAtToCheck) {
            return fail("VALIDATION_ERROR", "Data fine deve essere successiva alla data inizio", 400);
          }
        } else {
          // Se startAt non è in update, recupera quello esistente
          const [existing] = await db
            .select({ startAt: events.startAt, date: events.date })
            .from(events)
            .where(eq(events.id, eventId))
            .limit(1);
          const currentStartAt = existing?.startAt || existing?.date;
          if (currentStartAt && endAtObj <= new Date(currentStartAt.toString())) {
            return fail("VALIDATION_ERROR", "Data fine deve essere successiva alla data inizio", 400);
          }
        }
        updateData.endAt = endAtObj;
      } else {
        updateData.endAt = null;
      }
    }

    if (validation.data.notes !== undefined) {
      updateData.notes = validation.data.notes || null;
    }

    if (validation.data.description !== undefined) {
      updateData.description = validation.data.description || null;
    }

    if (validation.data.eventType !== undefined) {
      updateData.eventType = validation.data.eventType || null;
    }

    if (validation.data.coverImage !== undefined) {
      updateData.coverImage = validation.data.coverImage || null;
    }

    if (validation.data.status) {
      updateData.status = validation.data.status;
    }

    if (validation.data.options !== undefined) {
      updateData.options = validation.data.options || null;
    }

    if (Object.keys(updateData).length === 0) {
      return fail("VALIDATION_ERROR", "Nessun campo da aggiornare", 400);
    }

    // Aggiorna evento
    const [updated] = await db
      .update(events)
      .set(updateData)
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
        name: updated.name || updated.title || "", // Mappa title come name per compatibilità frontend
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
      console.error("[CONSOLE/EVENTS/PATCH] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante l'aggiornamento dell'evento", 500);
  }
}

export async function DELETE(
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

    if (!isUuid(eventId)) {
      return fail("BAD_REQUEST", "Invalid eventId", 400);
    }

    // Verifica ownership
    const event = await verifyEventOwnership(eventId, session.tid);
    if (!event) {
      return fail("NOT_FOUND", "Evento non trovato", 404);
    }

    // Elimina evento
    await db.delete(events).where(eq(events.id, eventId));

    return respond({ deleted: true });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/EVENTS/DELETE] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante l'eliminazione dell'evento", 500);
  }
}
