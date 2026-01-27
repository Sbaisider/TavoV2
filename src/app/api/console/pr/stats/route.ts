// src/app/api/console/pr/stats/route.ts
/*
GET /api/console/pr/stats - Statistiche PR aggregate per venue manager
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { events } from "@/db/schema";
import { eq } from "drizzle-orm";
import { respond, fail, HttpError } from "@/app/api/utils/errors";
import { getUserTenantRoles } from "@/lib/tenantRoles";
import type { EventPrOptions, PRList, PRInvite } from "@/lib/eventOptions";

export async function GET(req: Request) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    // Solo venue admin/manager/owner può vedere le statistiche aggregate
    const tenantRoles = await getUserTenantRoles(db, session.tid, session.id);
    if (!tenantRoles.isOwner && !tenantRoles.isAdmin && !tenantRoles.isManager) {
      return fail("FORBIDDEN", "Solo admin/manager può visualizzare le statistiche PR", 403);
    }

    // Carica tutti gli eventi del tenant (passati e futuri) con PR abilitato
    const allEvents = await db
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
      .where(eq(events.tenantId, session.tid))
      .orderBy(events.startAt || events.date);

    // Aggrega statistiche da tutti gli eventi con PR
    let totalEventsWithPR = 0;
    let totalLists = 0;
    let totalPax = 0;
    let totalConfirmedPax = 0;
    let totalCheckedInPax = 0;
    let totalNoShowPax = 0;
    let totalInvites = 0;

    const eventsStats: Array<{
      eventId: string;
      eventName: string;
      startAt: string | null;
      listsCount: number;
      totalPax: number;
      confirmedPax: number;
      checkedInPax: number;
      noShowPax: number;
      noShowRate: number;
    }> = [];

    for (const event of allEvents) {
      const options = (event.options as any) || {};
      const pr: EventPrOptions = options.pr || null;

      if (!pr || !pr.enabled) {
        continue;
      }

      totalEventsWithPR++;
      const lists: PRList[] = pr.lists || [];
      totalLists += lists.length;

      let eventTotalPax = 0;
      let eventConfirmedPax = 0;
      let eventCheckedInPax = 0;
      let eventNoShowPax = 0;
      let eventTotalInvites = 0;

      for (const list of lists) {
        for (const invite of list.invites) {
          eventTotalInvites++;
          eventTotalPax += invite.pax;

          if (invite.status === "CONFIRMED" || invite.status === "CHECKED_IN") {
            eventConfirmedPax += invite.pax;
          }
          if (invite.status === "CHECKED_IN") {
            eventCheckedInPax += invite.pax;
          }
          if (invite.status === "NO_SHOW") {
            eventNoShowPax += invite.pax;
          }
        }
      }

      totalPax += eventTotalPax;
      totalConfirmedPax += eventConfirmedPax;
      totalCheckedInPax += eventCheckedInPax;
      totalNoShowPax += eventNoShowPax;
      totalInvites += eventTotalInvites;

      // Calcola no-show rate (solo per eventi passati o con checked-in)
      const noShowRate =
        eventCheckedInPax + eventNoShowPax > 0
          ? (eventNoShowPax / (eventCheckedInPax + eventNoShowPax)) * 100
          : 0;

      eventsStats.push({
        eventId: event.id,
        eventName: event.name || event.title || "",
        startAt: event.startAt ? event.startAt.toISOString() : (event.date ? event.date.toISOString() : null),
        listsCount: lists.length,
        totalPax: eventTotalPax,
        confirmedPax: eventConfirmedPax,
        checkedInPax: eventCheckedInPax,
        noShowPax: eventNoShowPax,
        noShowRate: Math.round(noShowRate * 100) / 100, // Arrotonda a 2 decimali
      });
    }

    // Calcola no-show rate globale
    const globalNoShowRate =
      totalCheckedInPax + totalNoShowPax > 0
        ? (totalNoShowPax / (totalCheckedInPax + totalNoShowPax)) * 100
        : 0;

    return respond({
      summary: {
        totalEventsWithPR,
        totalLists,
        totalPax,
        totalConfirmedPax,
        totalCheckedInPax,
        totalNoShowPax,
        totalInvites,
        globalNoShowRate: Math.round(globalNoShowRate * 100) / 100,
      },
      events: eventsStats,
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/PR/STATS] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il recupero delle statistiche PR", 500);
  }
}
