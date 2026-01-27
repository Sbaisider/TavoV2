// src/app/api/console/tenant/memberships/[userId]/route.ts
/*
DELETE /api/console/tenant/memberships/[userId] - Rimuovi membro dal tenant
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { tenantMemberships } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { respond, fail, HttpError } from "@/app/api/utils/errors";
import { getUserTenantRoles } from "@/lib/tenantRoles";

// Verifica se una stringa è un UUID valido
function isUuid(value: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    // Solo venue admin/manager/owner può rimuovere membri
    const viewerRoles = await getUserTenantRoles(db, session.tid, session.id);
    if (!viewerRoles.isOwner && !viewerRoles.isAdmin && !viewerRoles.isManager) {
      return fail("FORBIDDEN", "Solo admin/manager può rimuovere membri", 403);
    }

    const { userId } = await params;

    if (!isUuid(userId)) {
      return fail("BAD_REQUEST", "Invalid userId", 400);
    }

    // Non permettere di rimuovere se stessi
    if (userId === session.id) {
      return fail("VALIDATION_ERROR", "Non puoi rimuovere te stesso dal tenant", 400);
    }

    // Rimuovi membership
    await db
      .delete(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.userId, userId),
          eq(tenantMemberships.tenantId, session.tid)
        )
      );

    return respond({
      message: "Membro rimosso con successo",
      userId,
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/TENANT/MEMBERSHIPS/DELETE] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante la rimozione del membro", 500);
  }
}
