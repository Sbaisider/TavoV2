// src/lib/permissions.ts
/*
Helper functions per verificare permessi utente basati su ruoli tenant-scoped
*/
import { db } from "@/lib/db";
import { userRoles, roles, tenants, userTenants } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getUserTenantRoles } from "@/lib/tenantRoles";

/**
 * Verifica se un utente ha un ruolo specifico in un tenant
 */
export async function hasRole(userId: string, tenantId: string, roleKey: string): Promise<boolean> {
  const result = await db
    .select({ role: roles.key })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(
      and(
        eq(userRoles.userId, userId),
        eq(userRoles.tenantId, tenantId),
        eq(roles.key, roleKey)
      )
    )
    .limit(1);

  return result.length > 0;
}

/**
 * Verifica se un utente ha uno dei ruoli specificati in un tenant
 */
export async function hasAnyRole(userId: string, tenantId: string, roleKeys: string[]): Promise<boolean> {
  if (roleKeys.length === 0) return false;

  const result = await db
    .select({ role: roles.key })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(
      and(
        eq(userRoles.userId, userId),
        eq(userRoles.tenantId, tenantId)
      )
    );

  const userRolesList = result.map((r) => r.role);
  return roleKeys.some((key) => userRolesList.includes(key));
}

/**
 * Verifica se un utente è owner o admin/manager di un tenant
 */
export async function isTenantAdmin(userId: string, tenantId: string): Promise<boolean> {
  const roles = await getUserTenantRoles(null, tenantId, userId);
  return roles.isOwner || roles.isAdmin || roles.isManager;
}

/**
 * Verifica se un utente è PR in un tenant
 */
export async function isPRUser(userId: string, tenantId: string): Promise<boolean> {
  const roles = await getUserTenantRoles(null, tenantId, userId);
  return roles.isPR;
}

/**
 * Verifica se un utente è staff in un tenant
 */
export async function isStaffUser(userId: string, tenantId: string): Promise<boolean> {
  const roles = await getUserTenantRoles(null, tenantId, userId);
  return roles.isStaff;
}

/**
 * Ottiene tutti i ruoli di un utente in un tenant
 */
export async function getUserRoles(userId: string, tenantId: string): Promise<string[]> {
  const result = await db
    .select({ role: roles.key })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(
      and(
        eq(userRoles.userId, userId),
        eq(userRoles.tenantId, tenantId)
      )
    );

  return result.map((r) => r.role as string);
}
