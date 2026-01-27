// src/app/api/tenants/select/route.ts
/*
POST /api/tenants/select
Seleziona un tenant per l'utente loggato e aggiorna la sessione con tid e roles.

Body: { tenantId: string } oppure { tenantKey: string }
Response: { ok: true, data: { tid: string } }

IMPORTANTE: Setta JWT con tid nel payload. Il cookie è gestito da setSessionCookie().

TEST MANUALE:
1. Login
2. Vai su /console/select-tenant
3. Click su un tenant
4. Verifica che la sessione venga aggiornata con tid e roles
5. Redirect a /console/app
*/
import { readSession, createToken, setSessionCookie } from "@/lib/auth";
import { getRolesForUserTenant } from "@/services/auth.service";
import { db } from "@/lib/db";
import { tenants, userTenants } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { HttpError, respond, fail } from "@/app/api/utils/errors";

const BodySchema = z.object({
  tenantId: z.string().uuid().optional(),
  tenantKey: z.string().optional(),
}).refine((data) => data.tenantId || data.tenantKey, {
  message: "tenantId o tenantKey è richiesto",
});

export async function POST(req: Request) {
  const isDev = process.env.NODE_ENV === "development";
  
  try {
    // 1. Verifica sessione valida
    const sess = await readSession();
    if (!sess) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    // 2. Estrai userId - usa sess.id (stesso campo usato in /api/tenants/my)
    const userId = sess.id;
    
    if (!userId) {
      return fail("UNAUTHENTICATED", "ID utente non disponibile nella sessione", 401);
    }

    // 3. Leggi body
    const body = await req.json().catch(() => ({}));
    const validation = BodySchema.safeParse(body);

    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400);
    }

    const { tenantId: rawTenantId, tenantKey } = validation.data;

    // 4. Se tenantKey è fornito, trova tenantId
    let tenantId: string;
    if (rawTenantId) {
      tenantId = rawTenantId;
    } else if (tenantKey) {
      // Cerca tenant per slug o UUID
      const tenantResult = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(
          or(
            eq(tenants.slug, tenantKey),
            eq(tenants.id, tenantKey)
          )
        )
        .limit(1);

      if (tenantResult.length === 0) {
        return fail("TENANT_NOT_FOUND", "Tenant non trovato", 404);
      }

      tenantId = tenantResult[0].id;
    } else {
      return fail("VALIDATION_ERROR", "tenantId o tenantKey è richiesto", 400);
    }

    // Log dev-only (non sensibile)
    if (isDev) {
      console.log("[TENANTS/SELECT] userId:", userId, "tenantId:", tenantId, "tenantKey:", tenantKey || "none");
    }

    // 5. Verifica membership - STESSA LOGICA di /api/tenants/my
    // Prima: verifica userTenants (membership esplicita)
    const viaMemberships = await db
      .select({ tenantId: userTenants.tenantId })
      .from(userTenants)
      .where(eq(userTenants.userId, userId));

    const membershipTenantIds = viaMemberships.map((r) => r.tenantId);
    
    // Log dev-only
    if (isDev) {
      console.log("[TENANTS/SELECT] membership rows:", viaMemberships.length, "tenantIds:", membershipTenantIds);
    }

    let isAuthorized = membershipTenantIds.includes(tenantId);

    // Fallback: verifica ownerUserId (se non trovato in userTenants)
    if (!isAuthorized) {
      const viaOwner = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(eq(tenants.ownerUserId, userId))
        .limit(1);

      if (isDev) {
        console.log("[TENANTS/SELECT] owner check:", viaOwner.length > 0 ? "found" : "not found");
      }

      isAuthorized = viaOwner.length > 0 && viaOwner[0].id === tenantId;
    }

    if (!isAuthorized) {
      if (isDev) {
        console.log("[TENANTS/SELECT] FORBIDDEN: userId", userId, "non è membro di tenantId", tenantId);
      }
      return fail("FORBIDDEN", "Non sei membro di questo tenant", 403);
    }

    // 6. Ottieni roles per questo tenant
    const roles = await getRolesForUserTenant(userId, tenantId);

    // 7. Crea nuovo token con tid e roles
    const newToken = await createToken({
      id: sess.id,
      username: sess.username,
      isPlatformAdmin: sess.isPlatformAdmin,
      tid: tenantId,
      roles: roles.length > 0 ? roles : undefined,
    });

    // 8. Setta cookie sessione aggiornato (JWT con tid) - path "/" per essere disponibile ovunque
    await setSessionCookie(newToken);

    // 9. Ritorna successo
    if (isDev) {
      console.log("[TENANTS/SELECT] SUCCESS: tid", tenantId, "selected for userId", userId);
    }

    return respond({ tid: tenantId });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    console.error("[TENANTS/SELECT] error:", e);
    return fail("SERVER_ERROR", "Errore durante la selezione del tenant", 500);
  }
}
