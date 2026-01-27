// src/app/api/console/events/[eventId]/permissions/route.ts
/*
GET /api/console/events/[eventId]/permissions - Verifica permessi utente per l'evento
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { events } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { respond, fail, HttpError } from "@/app/api/utils/errors";
import { getUserTenantRoles } from "@/lib/tenantRoles";

// Verifica se una stringa è un UUID valido
function isUuid(value: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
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

    // Verifica ownership
    const [event] = await db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.tenantId, session.tid)))
      .limit(1);

    if (!event) {
      return fail("NOT_FOUND", "Evento non trovato", 404);
    }

    // Verifica permessi usando il nuovo helper
    const tenantRoles = await getUserTenantRoles(db, session.tid, session.id);

    return respond({
      permissions: {
        canEditTickets: tenantRoles.isOwner || tenantRoles.isAdmin || tenantRoles.isManager, // Solo admin/manager/owner
        canEditPRLists: tenantRoles.isPR, // Solo PR users
        canViewPRLists: tenantRoles.isOwner || tenantRoles.isAdmin || tenantRoles.isManager || tenantRoles.isPR || tenantRoles.isStaff, // Tutti possono vedere
        canConfigurePRSystem: tenantRoles.isOwner || tenantRoles.isAdmin || tenantRoles.isManager, // Solo admin/manager/owner per configurazione
        isAdmin: tenantRoles.isOwner || tenantRoles.isAdmin || tenantRoles.isManager,
        isPR: tenantRoles.isPR,
        isStaff: tenantRoles.isStaff,
        roles: tenantRoles.rawRoles,
        userId: session.id, // ID utente per filtraggio liste PR
      },
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/EVENTS/PERMISSIONS] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante la verifica dei permessi", 500);
  }
}
