// src/app/api/console/pr/events/route.ts
/*
GET /api/console/pr/events - Lista eventi futuri con liste PR per il PR user corrente
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { events } from "@/db/schema";
import { eq, and, gte, or, isNull } from "drizzle-orm";
import { respond, fail, HttpError } from "@/app/api/utils/errors";
import { getUserTenantRoles } from "@/lib/tenantRoles";
import { sql } from "drizzle-orm";
import type { EventPrOptions, PRList } from "@/lib/eventOptions";

export async function GET(req: Request) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    // Verifica che l'utente sia PR
    const tenantRoles = await getUserTenantRoles(db, session.tid, session.id);
    if (!tenantRoles.isPR && !tenantRoles.isAdmin && !tenantRoles.isManager && !tenantRoles.isOwner) {
      return fail("FORBIDDEN", "Solo PR users o admin possono visualizzare eventi PR", 403);
    }

    // Carica eventi futuri del tenant con PR abilitato
    const now = new Date();
    const upcomingEvents = await db
      .select({
        id: events.id,
        name: events.name,
        title: events.title,
        status: events.status,
        startAt: events.startAt,
        endAt: events.endAt,
        date: events.date,
        options: events.options,
      })
      .from(events)
      .where(
        and(
          eq(events.tenantId, session.tid),
          eq(events.status, "published"),
          sql`COALESCE(${events.startAt}, ${events.date}) >= ${now}`
        )
      )
      .orderBy(sql`COALESCE(${events.startAt}, ${events.date})`);

    // Filtra eventi con PR abilitato e estrai liste PR
    const eventsWithPR = upcomingEvents
      .map((event) => {
        const options = (event.options as any) || {};
        const pr: EventPrOptions = options.pr || null;

        if (!pr || !pr.enabled) {
          return null;
        }

        // Se è PR user (non admin), mostra solo le sue liste
        // Se è admin/manager, mostra tutte le liste
        let lists: PRList[] = pr.lists || [];
        if (tenantRoles.isPR && !tenantRoles.isAdmin && !tenantRoles.isManager && !tenantRoles.isOwner) {
          lists = lists.filter((list) => list.ownerUserId === session.id);
        }

        // Calcola statistiche per ogni lista
        const listsWithStats = lists.map((list) => {
          const totalPax = list.invites.reduce((sum, inv) => sum + inv.pax, 0);
          const confirmedPax = list.invites
            .filter((inv) => inv.status === "CONFIRMED" || inv.status === "CHECKED_IN")
            .reduce((sum, inv) => sum + inv.pax, 0);
          const checkedInPax = list.invites
            .filter((inv) => inv.status === "CHECKED_IN")
            .reduce((sum, inv) => sum + inv.pax, 0);
          const noShowPax = list.invites
            .filter((inv) => inv.status === "NO_SHOW")
            .reduce((sum, inv) => sum + inv.pax, 0);

          return {
            ...list,
            stats: {
              totalPax,
              confirmedPax,
              checkedInPax,
              noShowPax,
              totalInvites: list.invites.length,
              remainingCap: list.cap ? list.cap - totalPax : null,
            },
          };
        });

        return {
          id: event.id,
          name: event.name || event.title || "",
          startAt: event.startAt ? event.startAt.toISOString() : (event.date ? event.date.toISOString() : null),
          endAt: event.endAt ? event.endAt.toISOString() : null,
          prPolicy: pr.policy,
          lists: listsWithStats,
        };
      })
      .filter((e) => e !== null);

    return respond({
      events: eventsWithPR,
      viewer: {
        isPR: tenantRoles.isPR,
        isAdmin: tenantRoles.isAdmin || tenantRoles.isOwner,
        userId: session.id,
      },
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/PR/EVENTS] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il recupero degli eventi PR", 500);
  }
}
