import { db } from "@/lib/db";
import { users, userTenants, roles, userRoles } from "../../src/db/schema";
import { eq, and } from "drizzle-orm";
import bcrypt from "bcryptjs";

export async function findUserByUsername(username: string) {
  const res = await db.select().from(users).where(eq(users.username, username)).limit(1);
  return res[0] || null;
}
export async function verifyPassword(hash: string, password: string) { return bcrypt.compare(password, hash); }
export async function getTenantsForUser(userId: string) {
  const res = await db.select().from(userTenants).where(eq(userTenants.userId, userId));
  return res.map(r => r.tenantId);
}
export async function getRolesForUserTenant(userId: string, tenantId: string) {
  const res = await db.select({ role: roles.key })
    .from(userRoles).leftJoin(roles, eq(userRoles.roleId, roles.id))
    .where(and(eq(userRoles.userId, userId), eq(userRoles.tenantId, tenantId)));
  return res.map(r => r.role as string);
}
