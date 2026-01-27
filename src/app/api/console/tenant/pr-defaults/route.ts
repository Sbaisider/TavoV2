// src/app/api/console/tenant/pr-defaults/route.ts
/*
GET /api/console/tenant/pr-defaults - Recupera i default PR del tenant
PATCH /api/console/tenant/pr-defaults - Aggiorna i default PR del tenant
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { tenants } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { respond, fail, HttpError } from "@/app/api/utils/errors";
import { getUserTenantRoles } from "@/lib/tenantRoles";
import {
  getTenantPrDefaults,
  ZPRPolicy,
  type TenantPrDefaults,
} from "@/lib/eventOptions";

const UpdatePrDefaultsSchema = z.object({
  enabled: z.boolean().optional(),
  policy: ZPRPolicy.partial().optional(),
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

    // Solo venue admin/manager/owner può vedere i default
    const viewerRoles = await getUserTenantRoles(db, session.tid, session.id);
    if (!viewerRoles.isOwner && !viewerRoles.isAdmin && !viewerRoles.isManager) {
      return fail("FORBIDDEN", "Solo admin/manager può visualizzare i default PR", 403);
    }

    let tenantOptions: any = null;

    try {
      const [tenant] = await db
        .select({ options: tenants.options })
        .from(tenants)
        .where(eq(tenants.id, session.tid))
        .limit(1);

      if (!tenant) {
        return fail("NOT_FOUND", "Tenant non trovato", 404);
      }

      tenantOptions = tenant.options;
    } catch (e: any) {
      // Se la colonna options non esiste, usa null (verrà usato default globale)
      if (e.message?.includes("does not exist") || e.code === "42703") {
        if (process.env.NODE_ENV === "development") {
          console.warn("[CONSOLE/TENANT/PR-DEFAULTS] Tenant options column does not exist, using global defaults");
        }
        tenantOptions = null;
      } else {
        throw e;
      }
    }

    const defaults = getTenantPrDefaults(tenantOptions);

    return respond({
      prDefaults: defaults,
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/TENANT/PR-DEFAULTS] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il recupero dei default PR", 500);
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    // Solo venue admin/manager/owner può modificare i default
    const viewerRoles = await getUserTenantRoles(db, session.tid, session.id);
    if (!viewerRoles.isOwner && !viewerRoles.isAdmin && !viewerRoles.isManager) {
      return fail("FORBIDDEN", "Solo admin/manager può modificare i default PR", 403);
    }

    const body = await req.json().catch(() => ({}));
    const validation = UpdatePrDefaultsSchema.safeParse(body);

    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400);
    }

    // Verifica che la colonna options esista prima di procedere
    let currentOptions: any = {};
    let tenantExists = false;

    try {
      const [tenant] = await db
        .select({ id: tenants.id, options: tenants.options })
        .from(tenants)
        .where(eq(tenants.id, session.tid))
        .limit(1);

      if (!tenant) {
        return fail("NOT_FOUND", "Tenant non trovato", 404);
      }

      tenantExists = true;
      currentOptions = (tenant.options as any) || {};
    } catch (e: any) {
      // Se la colonna options non esiste, dobbiamo aggiungerla prima
      if (e.message?.includes("does not exist") || e.code === "42703") {
        return fail(
          "MIGRATION_REQUIRED",
          "La colonna 'options' non esiste nella tabella 'tenants'. Esegui: pnpm db:migrate o aggiungi manualmente la colonna JSONB.",
          500
        );
      }
      throw e;
    }

    // Merge non distruttivo dei default PR
    const currentDefaults = getTenantPrDefaults(currentOptions);

    const updatedDefaults: TenantPrDefaults = {
      enabled: validation.data.enabled !== undefined ? validation.data.enabled : currentDefaults.enabled,
      policy: {
        enabled: validation.data.policy?.enabled !== undefined ? validation.data.policy.enabled : currentDefaults.policy.enabled,
        mode: validation.data.policy?.mode || currentDefaults.policy.mode,
        maxPerInvite: validation.data.policy?.maxPerInvite !== undefined ? validation.data.policy.maxPerInvite : currentDefaults.policy.maxPerInvite,
        maxPerList: validation.data.policy?.maxPerList !== undefined ? validation.data.policy.maxPerList : currentDefaults.policy.maxPerList,
        closeAt: validation.data.policy?.closeAt !== undefined ? validation.data.policy.closeAt : currentDefaults.policy.closeAt,
        requireApproval: validation.data.policy?.requireApproval !== undefined ? validation.data.policy.requireApproval : currentDefaults.policy.requireApproval,
      },
    };

    // Aggiorna tenant con options merge
    const updatedOptions = {
      ...currentOptions,
      prDefaults: updatedDefaults,
    };

    let updated;
    try {
      [updated] = await db
        .update(tenants)
        .set({ options: updatedOptions })
        .where(eq(tenants.id, session.tid))
        .returning({
          id: tenants.id,
          name: tenants.name,
          options: tenants.options,
        });
    } catch (e: any) {
      // Se la colonna options non esiste, restituisci errore chiaro
      if (e.message?.includes("does not exist") || e.code === "42703") {
        return fail(
          "MIGRATION_REQUIRED",
          "La colonna 'options' non esiste nella tabella 'tenants'. Esegui: pnpm db:migrate o aggiungi manualmente la colonna JSONB.",
          500
        );
      }
      throw e;
    }

    return respond({
      tenant: {
        id: updated.id,
        name: updated.name,
      },
      prDefaults: updatedDefaults,
    });
  } catch (e: unknown) {
    if (e instanceof HttpError) {
      return fail(e.code, e.message, e.status);
    }
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/TENANT/PR-DEFAULTS] PATCH error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante l'aggiornamento dei default PR", 500);
  }
}
