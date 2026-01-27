// src/app/api/console/tenant/memberships/route.ts
/*
GET /api/console/tenant/memberships - Lista membri del tenant con ruoli
POST /api/console/tenant/memberships - Aggiungi/aggiorna ruoli per un utente
DELETE /api/console/tenant/memberships/[userId] - Rimuovi membro (opzionale)
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { tenantMemberships, users, tenants } from "@/db/schema";
import { eq, and, or, ilike } from "drizzle-orm";
import { z } from "zod";
import { respond, fail, HttpError } from "@/app/api/utils/errors";
import { getUserTenantRoles } from "@/lib/tenantRoles";
import { sql } from "drizzle-orm";

const AddMembershipSchema = z.object({
  userIdentifier: z.string().min(1, "Email o username richiesto"), // email o username
  roles: z.array(z.string().min(1)).min(1, "Almeno un ruolo richiesto"),
});

export async function GET(req: Request) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    // Solo venue admin/manager/owner può vedere i membri
    const viewerRoles = await getUserTenantRoles(db, session.tid, session.id);
    if (!viewerRoles.isOwner && !viewerRoles.isAdmin && !viewerRoles.isManager) {
      return fail("FORBIDDEN", "Solo admin/manager può visualizzare i membri", 403);
    }

    // Carica tutti i membri del tenant
    const memberships = await db
      .select({
        id: tenantMemberships.id,
        userId: tenantMemberships.userId,
        roles: tenantMemberships.roles,
        createdAt: tenantMemberships.createdAt,
        userEmail: users.email,
        userUsername: users.username,
      })
      .from(tenantMemberships)
      .innerJoin(users, eq(tenantMemberships.userId, users.id))
      .where(eq(tenantMemberships.tenantId, session.tid));

    // Parse roles da formato PostgreSQL array
    const parsed = memberships.map((m) => {
      let rolesArray: string[] = [];
      const rolesStr = m.roles as string;
      if (rolesStr && rolesStr.startsWith("{") && rolesStr.endsWith("}")) {
        rolesArray = rolesStr
          .slice(1, -1)
          .split(",")
          .map((r) => r.trim().replace(/^"|"$/g, ""))
          .filter((r) => r.length > 0);
      } else if (Array.isArray(rolesStr)) {
        rolesArray = rolesStr;
      }

      return {
        id: m.id,
        userId: m.userId,
        email: m.userEmail,
        username: m.userUsername,
        roles: rolesArray,
        createdAt: m.createdAt?.toISOString() || null,
      };
    });

    return respond({
      memberships: parsed,
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/TENANT/MEMBERSHIPS] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il recupero dei membri", 500);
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

    // Solo venue admin/manager/owner può aggiungere/modificare membri
    const viewerRoles = await getUserTenantRoles(db, session.tid, session.id);
    if (!viewerRoles.isOwner && !viewerRoles.isAdmin && !viewerRoles.isManager) {
      return fail("FORBIDDEN", "Solo admin/manager può gestire i membri", 403);
    }

    const body = await req.json().catch(() => ({}));
    const validation = AddMembershipSchema.safeParse(body);

    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400);
    }

    const { userIdentifier, roles: rolesArray } = validation.data;

    // Cerca utente per email o username
    const [user] = await db
      .select({ id: users.id, email: users.email, username: users.username })
      .from(users)
      .where(
        or(
          eq(users.email, userIdentifier),
          eq(users.username, userIdentifier),
          ilike(users.email, `%${userIdentifier}%`),
          ilike(users.username, `%${userIdentifier}%`)
        )
      )
      .limit(1);

    if (!user) {
      return fail("NOT_FOUND", `Utente non trovato: ${userIdentifier}`, 404);
    }

    // Verifica che il tenant esista
    const [tenant] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.id, session.tid))
      .limit(1);

    if (!tenant) {
      return fail("NOT_FOUND", "Tenant non trovato", 404);
    }

    // Cerca membership esistente
    const [existing] = await db
      .select({ id: tenantMemberships.id, roles: tenantMemberships.roles })
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.userId, user.id),
          eq(tenantMemberships.tenantId, session.tid)
        )
      )
      .limit(1);

    // Converti array di ruoli in formato PostgreSQL text array: {role1,role2}
    const rolesPgArray = `{${rolesArray.map((r) => `"${r}"`).join(",")}}`;

    if (existing) {
      // Aggiorna membership esistente
      const [updated] = await db
        .update(tenantMemberships)
        .set({ roles: sql`${rolesPgArray}::text[]` })
        .where(eq(tenantMemberships.id, existing.id))
        .returning({
          id: tenantMemberships.id,
          userId: tenantMemberships.userId,
          roles: tenantMemberships.roles,
          createdAt: tenantMemberships.createdAt,
        });

      return respond({
        membership: {
          id: updated.id,
          userId: updated.userId,
          email: user.email,
          username: user.username,
          roles: rolesArray,
          createdAt: updated.createdAt?.toISOString() || null,
        },
        action: "updated",
      });
    } else {
      // Crea nuova membership
      const [created] = await db
        .insert(tenantMemberships)
        .values({
          userId: user.id,
          tenantId: session.tid,
          roles: sql`${rolesPgArray}::text[]`,
        })
        .returning({
          id: tenantMemberships.id,
          userId: tenantMemberships.userId,
          roles: tenantMemberships.roles,
          createdAt: tenantMemberships.createdAt,
        });

      return respond({
        membership: {
          id: created.id,
          userId: created.userId,
          email: user.email,
          username: user.username,
          roles: rolesArray,
          createdAt: created.createdAt?.toISOString() || null,
        },
        action: "created",
      });
    }
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/TENANT/MEMBERSHIPS] POST error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante l'aggiornamento dei membri", 500);
  }
}
