// src/lib/tenantRoles.ts
/*
Helper per risolvere i ruoli utente per il tenant corrente
*/
import { db as defaultDb } from "@/lib/db";
import { tenants, userRoles, roles, tenantMemberships } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { sql } from "drizzle-orm";
import type * as schema from "@/db/schema";

export type UserTenantRoles = {
  isOwner: boolean;
  isAdmin: boolean;
  isManager: boolean;
  isPR: boolean;
  isStaff: boolean;
  rawRoles: string[];
};

/**
 * Risolve tutti i ruoli di un utente per un tenant specifico
 * 
 * @param db - Istanza database Drizzle (opzionale, usa default se non fornito)
 * @param tenantId - ID del tenant
 * @param userId - ID dell'utente
 * @returns Oggetto con ruoli mappati e array rawRoles
 */
export async function getUserTenantRoles(
  db: typeof defaultDb | null = null,
  tenantId: string,
  userId: string
): Promise<UserTenantRoles> {
  const dbInstance = db || defaultDb;

  // Verifica ownership
  const [tenant] = await dbInstance
    .select({ ownerUserId: tenants.ownerUserId })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);

  const isOwner = tenant?.ownerUserId === userId;

  // Prova prima a leggere da tenant_memberships (nuova tabella semplificata)
  let rawRoles: string[] = [];
  
  try {
    const [membership] = await dbInstance
      .select({ roles: tenantMemberships.roles })
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.userId, userId),
          eq(tenantMemberships.tenantId, tenantId)
        )
      )
      .limit(1);

    if (membership?.roles) {
      // Parse PostgreSQL array text format: {role1,role2} -> ["role1", "role2"]
      const rolesStr = membership.roles as string;
      if (rolesStr && rolesStr.startsWith("{") && rolesStr.endsWith("}")) {
        rawRoles = rolesStr
          .slice(1, -1)
          .split(",")
          .map((r) => r.trim().replace(/^"|"$/g, ""))
          .filter((r) => r.length > 0);
      } else if (Array.isArray(membership.roles)) {
        rawRoles = membership.roles;
      }
    }
  } catch (e: any) {
    // Se la tabella non esiste, fallback a userRoles
    if (process.env.NODE_ENV === "development") {
      console.warn("[TENANT_ROLES] tenant_memberships table may not exist, falling back to userRoles:", e.message);
    }
  }

  // Fallback: Query ruoli dall'userRoles table (sistema legacy)
  if (rawRoles.length === 0) {
    try {
      const roleResults = await dbInstance
        .select({ role: roles.key })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(
          and(
            eq(userRoles.userId, userId),
            eq(userRoles.tenantId, tenantId)
          )
        );

      rawRoles = roleResults.map((r) => r.role as string);
    } catch (e: any) {
      // Se anche userRoles fallisce, usa array vuoto
      if (process.env.NODE_ENV === "development") {
        console.warn("[TENANT_ROLES] userRoles query failed:", e.message);
      }
    }
  }

  // Mappa ruoli a booleani
  // ADMIN/OWNER/MANAGER -> elevated
  const elevatedRoles = ["admin", "owner", "manager"];
  const isAdmin = rawRoles.some((r) => r.toLowerCase() === "admin");
  const isManager = rawRoles.some((r) => r.toLowerCase() === "manager");

  // PR -> isPR
  const isPR = rawRoles.some((r) => r.toLowerCase() === "pr");

  // STAFF_BAR / STAFF_CAMBUSA / STAFF -> isStaff
  const staffRoles = ["staff", "staff_bar", "staff_cambusa"];
  const isStaff = rawRoles.some((r) => staffRoles.includes(r.toLowerCase()));

  return {
    isOwner: isOwner || isAdmin, // Owner è anche considerato admin
    isAdmin: isOwner || isAdmin, // Owner ha privilegi admin
    isManager: isManager,
    isPR,
    isStaff,
    rawRoles,
  };
}
