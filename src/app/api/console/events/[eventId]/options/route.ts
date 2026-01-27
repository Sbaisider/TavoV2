// src/app/api/console/events/[eventId]/options/route.ts
/*
PATCH /api/console/events/[eventId]/options - Aggiorna options.pr con permessi rigorosi

PERMESSI:
- VENUE_PR_SETTINGS: Solo owner/admin/manager può modificare enabled/policy/affiliates
- PR_LIST_UPSERT: Solo PR può creare/modificare le proprie liste (ownerUserId = session.id)
- PR_INVITE_UPSERT: Solo PR può gestire inviti nelle proprie liste
- PR_INVITE_DELETE: Solo PR può eliminare inviti dalle proprie liste
- Staff: Nessuna modifica (403)
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { events } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { respond, fail, HttpError } from "@/app/api/utils/errors";
import { getUserTenantRoles } from "@/lib/tenantRoles";
import {
  defaultPrOptions,
  ZPRPolicyPatch,
  ZAffiliatePatch,
  ZPrListUpsert,
  ZPrInviteUpsert,
  type EventPrOptions,
  type PRList,
  type PRInvite,
} from "@/lib/eventOptions";
import {
  ZTicketTypeArray,
  normalizeTicketTypes,
  defaultTicketChannels,
  type TicketType,
} from "@/lib/ticketTypes";

// Verifica se una stringa è un UUID valido
function isUuid(value: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
}

// Discriminated union per le operazioni PR
const VenuePrSettingsSchema = z.object({
  type: z.literal("VENUE_PR_SETTINGS"),
  payload: z.object({
    enabled: z.boolean().optional(),
    policy: ZPRPolicyPatch.optional(),
    affiliates: z.record(z.string(), ZAffiliatePatch).optional(), // Record<userId, PRAffiliate>
  }),
});

const PRListUpsertSchema = z.object({
  type: z.literal("PR_LIST_UPSERT"),
  payload: z.object({
    list: ZPrListUpsert,
  }),
});

const PRInviteUpsertSchema = z.object({
  type: z.literal("PR_INVITE_UPSERT"),
  payload: z.object({
    listId: z.string().uuid(),
    invite: ZPrInviteUpsert,
  }),
});

const PRInviteDeleteSchema = z.object({
  type: z.literal("PR_INVITE_DELETE"),
  payload: z.object({
    listId: z.string().uuid(),
    inviteId: z.string().uuid(),
  }),
});

const TicketsPatchSchema = z.object({
  tickets: ZTicketTypeArray.optional(),
});

const PrOptionsPatchSchema = z.discriminatedUnion("type", [
  VenuePrSettingsSchema,
  PRListUpsertSchema,
  PRInviteUpsertSchema,
  PRInviteDeleteSchema,
]);

// Schema combinato per accettare sia PR options che tickets
const OptionsPatchSchema = z.union([
  PrOptionsPatchSchema,
  TicketsPatchSchema,
]);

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

    // Verifica ownership e recupera evento
    const [event] = await db
      .select({ id: events.id, options: events.options })
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.tenantId, session.tid)))
      .limit(1);

    if (!event) {
      return fail("NOT_FOUND", "Evento non trovato", 404);
    }

    // Tutti gli utenti autorizzati (admin, PR, staff) possono leggere
    return respond({
      options: event.options || null,
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/EVENTS/OPTIONS/GET] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il recupero delle opzioni", 500);
  }
}

// Helper per generare codice invito univoco
function generateInviteCode(): string {
  return `INV-${crypto.randomUUID().substring(0, 8).toUpperCase()}`;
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

    // Carica evento
    const [event] = await db
      .select({ id: events.id, name: events.name, title: events.title, options: events.options })
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.tenantId, session.tid)))
      .limit(1);

    if (!event) {
      return fail("NOT_FOUND", "Evento non trovato", 404);
    }

    // Valida input (può essere PR options o tickets)
    const body = await req.json().catch(() => ({}));
    
    // Verifica permessi utente
    const tenantRoles = await getUserTenantRoles(db, session.tid, session.id);

    // Staff non può modificare nulla
    if (tenantRoles.isStaff && !tenantRoles.isAdmin && !tenantRoles.isManager && !tenantRoles.isPR) {
      return fail("FORBIDDEN", "Staff può solo visualizzare, non modificare", 403);
    }

    // Normalizza options con defaults - merge non distruttivo
    const existingOptions = (event.options as any) || {};
    let currentPr: EventPrOptions = existingOptions.pr || defaultPrOptions();
    if (typeof currentPr === "string") {
      try {
        currentPr = JSON.parse(currentPr);
      } catch {
        currentPr = defaultPrOptions();
      }
    }
    if (!currentPr || typeof currentPr !== "object") {
      currentPr = defaultPrOptions();
    }

    // Gestisci tickets se presente nel body
    if (body.tickets !== undefined) {
      // Solo admin/manager può modificare ticket
      if (!tenantRoles.isOwner && !tenantRoles.isAdmin && !tenantRoles.isManager) {
        return fail("FORBIDDEN", "Solo admin/manager può modificare i biglietti", 403);
      }

      // Valida tickets con Zod
      const ticketsValidation = TicketsPatchSchema.safeParse(body);
      if (!ticketsValidation.success) {
        return fail("VALIDATION_ERROR", ticketsValidation.error.errors[0].message, 400);
      }

      // Normalizza ticket types aggiungendo canali default se mancanti
      const normalizedTickets = ticketsValidation.data.tickets
        ? normalizeTicketTypes(ticketsValidation.data.tickets)
        : [];

      // Merge non distruttivo: mantieni tutte le altre opzioni esistenti
      const nextOptions = {
        ...existingOptions, // Mantieni tutte le opzioni esistenti (services, target, internal, etc.)
        tickets: normalizedTickets, // Aggiorna solo tickets
        pr: currentPr, // Mantieni PR options esistenti
      };

      const [updated] = await db
        .update(events)
        .set({ options: nextOptions })
        .where(eq(events.id, eventId))
        .returning({
          id: events.id,
          name: events.name,
          title: events.title,
          options: events.options,
        });

      return respond({
        tickets: normalizedTickets,
        event: {
          id: updated.id,
          name: updated.name || updated.title || "",
        },
      });
    }

    // Altrimenti gestisci PR options (discriminated union)
    const validation = PrOptionsPatchSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400);
    }

    // Applica patch PR in base al tipo
    switch (validation.data.type) {
      case "VENUE_PR_SETTINGS": {
        // Solo owner/admin/manager può modificare settings
        if (!tenantRoles.isOwner && !tenantRoles.isAdmin && !tenantRoles.isManager) {
          return fail("FORBIDDEN", "Solo owner/admin/manager può modificare le impostazioni PR del locale", 403);
        }

        const { enabled, policy, affiliates } = validation.data.payload;

        // Merge non distruttivo
        if (enabled !== undefined) {
          currentPr.enabled = enabled;
        }
        if (policy) {
          currentPr.policy = {
            ...currentPr.policy,
            ...policy,
          };
        }
        if (affiliates) {
          currentPr.affiliates = {
            ...currentPr.affiliates,
            ...affiliates,
          };
        }
        break;
      }

      case "PR_LIST_UPSERT": {
        // Solo PR può creare/modificare liste
        if (!tenantRoles.isPR) {
          return fail("FORBIDDEN", "Solo PR users possono gestire liste PR", 403);
        }

        const { list } = validation.data.payload;
        const listId = list.id || crypto.randomUUID();
        const existingListIndex = currentPr.lists.findIndex((l) => l.id === listId);

        // Se la lista esiste, verifica ownership
        if (existingListIndex >= 0) {
          const existingList = currentPr.lists[existingListIndex];
          if (existingList.ownerUserId !== session.id) {
            return fail("FORBIDDEN", "Non puoi modificare liste PR create da altri PR users", 403);
          }
        }

        // VALIDAZIONE 1: Se policy.maxPerList è impostato, list.cap non può superarlo
        if (currentPr.policy.maxPerList !== null && list.cap !== null && list.cap !== undefined) {
          if (list.cap > currentPr.policy.maxPerList) {
            return fail(
              "VALIDATION_ERROR",
              `La capacità della lista (${list.cap}) non può superare il massimo per lista impostato nella policy (${currentPr.policy.maxPerList})`,
              400
            );
          }
        }

        // Processa inviti e valida
        const processedInvites: PRInvite[] = [];
        for (const inv of list.invites || []) {
          // VALIDAZIONE 2: Se policy.maxPerInvite è impostato, invite.pax non può superarlo
          if (currentPr.policy.maxPerInvite !== null && inv.pax > currentPr.policy.maxPerInvite) {
            return fail(
              "VALIDATION_ERROR",
              `Il numero di persone per invito (${inv.pax}) non può superare il massimo per invito impostato nella policy (${currentPr.policy.maxPerInvite})`,
              400
            );
          }

          processedInvites.push({
            id: inv.id || crypto.randomUUID(),
            name: inv.name,
            pax: inv.pax,
            status: inv.status || "PENDING",
            note: inv.note ?? null,
            code: inv.code || generateInviteCode(),
            createdAt: inv.createdAt || new Date().toISOString(),
          });
        }

        // VALIDAZIONE 3: Se list.cap è impostato, il totale pax negli inviti non può superare cap
        if (list.cap !== null && list.cap !== undefined) {
          const totalPax = processedInvites.reduce((sum, inv) => sum + inv.pax, 0);
          if (totalPax > list.cap) {
            return fail(
              "VALIDATION_ERROR",
              `Il totale persone negli inviti (${totalPax}) supera la capacità della lista (${list.cap})`,
              400
            );
          }
        }

        // Crea/aggiorna lista
        const updatedList: PRList = {
          id: listId,
          ownerUserId: list.ownerUserId || session.id, // Assicura ownership
          name: list.name,
          mode: list.mode || "FREE",
          cap: list.cap ?? null,
          closeAt: list.closeAt ?? null,
          status: list.status || "OPEN",
          invites: processedInvites,
        };

        if (existingListIndex >= 0) {
          // Aggiorna lista esistente
          currentPr.lists[existingListIndex] = updatedList;
        } else {
          // Aggiungi nuova lista
          currentPr.lists.push(updatedList);
        }
        break;
      }

      case "PR_INVITE_UPSERT": {
        // PR può gestire inviti, staff può aggiornare solo lo status
        const isStaffOnlyUpdate = tenantRoles.isStaff && !tenantRoles.isPR && !tenantRoles.isAdmin && !tenantRoles.isManager && !tenantRoles.isOwner;
        
        if (!tenantRoles.isPR && !isStaffOnlyUpdate) {
          return fail("FORBIDDEN", "Solo PR users o staff possono gestire inviti", 403);
        }

        const { listId, invite } = validation.data.payload;
        const listIndex = currentPr.lists.findIndex((l) => l.id === listId);

        if (listIndex < 0) {
          return fail("NOT_FOUND", "Lista PR non trovata", 404);
        }

        const list = currentPr.lists[listIndex];

        // Verifica ownership della lista (solo per PR, staff può aggiornare status)
        if (!isStaffOnlyUpdate && list.ownerUserId !== session.id) {
          return fail("FORBIDDEN", "Non puoi gestire inviti in liste PR create da altri PR users", 403);
        }

        // Crea/aggiorna invito
        const inviteId = invite.id || crypto.randomUUID();
        const existingInviteIndex = list.invites.findIndex((inv) => inv.id === inviteId);
        const existingInvite = existingInviteIndex >= 0 ? list.invites[existingInviteIndex] : null;

        // Se è staff e sta solo aggiornando lo status, permettere anche se closeAt è passato
        const isStaffStatusOnlyUpdate = isStaffOnlyUpdate && existingInvite && 
          existingInvite.name === invite.name && 
          existingInvite.pax === invite.pax &&
          existingInvite.status !== invite.status;

        // VALIDAZIONE 4: Se closeAt è impostato e now > closeAt, non permettere creare/aggiornare inviti
        // (eccetto aggiornamenti di status da staff)
        if (list.closeAt) {
          const closeAtDate = new Date(list.closeAt);
          const now = new Date();
          if (now > closeAtDate && !isStaffStatusOnlyUpdate) {
            return fail(
              "VALIDATION_ERROR",
              `Le iscrizioni sono chiuse (chiusura: ${closeAtDate.toISOString()}). Non è possibile creare o modificare inviti.`,
              400
            );
          }
        }

        // VALIDAZIONE 1: Se policy.maxPerInvite è impostato, invite.pax non può superarlo
        if (currentPr.policy.maxPerInvite !== null && invite.pax > currentPr.policy.maxPerInvite) {
          return fail(
            "VALIDATION_ERROR",
            `Il numero di persone per invito (${invite.pax}) non può superare il massimo per invito impostato nella policy (${currentPr.policy.maxPerInvite})`,
            400
          );
        }

        const updatedInvite: PRInvite = {
          id: inviteId,
          name: invite.name,
          pax: invite.pax,
          status: invite.status || existingInvite?.status || "PENDING",
          note: invite.note ?? null,
          code: invite.code || existingInvite?.code || generateInviteCode(),
          createdAt: invite.createdAt || existingInvite?.createdAt || new Date().toISOString(),
        };

        // VALIDAZIONE 3: Se list.cap è impostato, il totale pax negli inviti non può superare cap
        if (list.cap !== null && list.cap !== undefined) {
          // Calcola il totale pax considerando l'invito aggiornato
          const otherInvitesPax = list.invites
            .filter((inv, idx) => idx !== existingInviteIndex)
            .reduce((sum, inv) => sum + inv.pax, 0);
          const totalPax = otherInvitesPax + updatedInvite.pax;

          if (totalPax > list.cap) {
            return fail(
              "VALIDATION_ERROR",
              `Il totale persone negli inviti (${totalPax}) supererebbe la capacità della lista (${list.cap})`,
              400
            );
          }
        }

        if (existingInviteIndex >= 0) {
          list.invites[existingInviteIndex] = updatedInvite;
        } else {
          list.invites.push(updatedInvite);
        }

        // Aggiorna la lista nell'array
        currentPr.lists[listIndex] = list;
        break;
      }

      case "PR_INVITE_DELETE": {
        // Solo PR può eliminare inviti
        if (!tenantRoles.isPR) {
          return fail("FORBIDDEN", "Solo PR users possono eliminare inviti", 403);
        }

        const { listId, inviteId } = validation.data.payload;
        const listIndex = currentPr.lists.findIndex((l) => l.id === listId);

        if (listIndex < 0) {
          return fail("NOT_FOUND", "Lista PR non trovata", 404);
        }

        const list = currentPr.lists[listIndex];

        // Verifica ownership della lista
        if (list.ownerUserId !== session.id) {
          return fail("FORBIDDEN", "Non puoi eliminare inviti da liste PR create da altri PR users", 403);
        }

        // Elimina invito
        const inviteIndex = list.invites.findIndex((inv) => inv.id === inviteId);
        if (inviteIndex < 0) {
          return fail("NOT_FOUND", "Invito non trovato", 404);
        }

        list.invites.splice(inviteIndex, 1);
        currentPr.lists[listIndex] = list;
        break;
      }
    }

    // Salva options aggiornato (merge non distruttivo, preserva altri campi)
    const updatedOptions = {
      ...currentOptions,
      pr: currentPr,
    };

    // Aggiorna evento
    const [updated] = await db
      .update(events)
      .set({ options: updatedOptions })
      .where(eq(events.id, eventId))
      .returning({
        id: events.id,
        name: events.name,
        title: events.title,
        options: events.options,
      });

    return respond({
      pr: currentPr, // Restituisce options.pr aggiornato
      event: {
        id: updated.id,
        name: updated.name || updated.title || "",
      },
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/EVENTS/OPTIONS/PATCH] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante l'aggiornamento delle opzioni", 500);
  }
}
