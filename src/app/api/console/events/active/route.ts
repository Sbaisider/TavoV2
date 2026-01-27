// src/app/api/console/events/active/route.ts
/*
GET /api/console/events/active - Lista eventi attivi (published o in corso) per il tenant corrente
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { events } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { respond, fail } from "@/app/api/utils/errors";
import { getUserTenantRoles } from "@/lib/tenantRoles";

export async function GET(req: Request) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    // Verifica permessi: solo staff/admin/manager può accedere
    const tenantRoles = await getUserTenantRoles(db, session.tid, session.id);
    if (!tenantRoles.isOwner && !tenantRoles.isAdmin && !tenantRoles.isManager && !tenantRoles.isStaff) {
      return fail("FORBIDDEN", "Solo staff/admin/manager può visualizzare eventi attivi", 403);
    }

    const now = new Date();

    // Eventi pubblicati e futuri (o in corso oggi)
    // Un evento è "attivo" se è published E (inizia nel futuro O è in corso oggi)
    const activeEvents = await db
      .select({
        id: events.id,
        name: events.name,
        title: events.title,
        status: events.status,
        date: events.date,
        startAt: events.startAt,
        endAt: events.endAt,
      })
      .from(events)
      .where(
        and(
          eq(events.tenantId, session.tid),
          eq(events.status, "published"), // Solo eventi pubblicati
          // Evento futuro (startAt o date >= oggi) - include eventi di oggi
          sql`COALESCE(${events.startAt}, ${events.date}) >= DATE_TRUNC('day', NOW())`
        )
      )
      .orderBy(sql`COALESCE(${events.startAt}, ${events.date}) ASC`);

    return respond({
      events: activeEvents.map((e) => ({
        id: e.id,
        name: e.name || e.title || "Evento",
        status: e.status,
        date: e.date?.toISOString() || null,
        startAt: e.startAt?.toISOString() || null,
        endAt: e.endAt?.toISOString() || null,
      })),
    });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/EVENTS/ACTIVE] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il caricamento degli eventi attivi", 500);
  }
}
