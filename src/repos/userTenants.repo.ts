import "server-only";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { and, eq, sql, asc } from "drizzle-orm";
import type { NewMembership } from "@/db/schema";

/**
 * userTenants concept is implemented via memberships table.
 * One row per (userId, tenantId) with role.
 */
export async function createMembership(data: NewMembership) {
  await db.insert(memberships).values(data);
}

export async function findFirstByUserId(userId: string) {
  return db.query.memberships.findFirst({
    where: and(
      eq(memberships.userId, userId),
      sql`${memberships.revokedAt} IS NULL`
    ),
    columns: { id: true, tenantId: true, userId: true, role: true },
  });
}

export async function findByUserAndTenant(userId: string, tenantId: string) {
  return db.query.memberships.findFirst({
    where: and(
      eq(memberships.userId, userId),
      eq(memberships.tenantId, tenantId),
      sql`${memberships.revokedAt} IS NULL`
    ),
    columns: { id: true, role: true },
  });
}

/** All active memberships for user (for login default-tenant resolution). */
export async function findAllByUserId(userId: string) {
  return db.query.memberships.findMany({
    where: and(
      eq(memberships.userId, userId),
      sql`${memberships.revokedAt} IS NULL`
    ),
    columns: {
      tenantId: true,
      role: true,
      scopeType: true,
      scopeLocationIdsJson: true,
      createdAt: true,
      revokedAt: true,
    },
  });
}

/** Active membership for (tenant, user) including the row id — for revoke/role-change guards. */
export async function findActiveMembership(tenantId: string, userId: string) {
  return db.query.memberships.findFirst({
    where: and(
      eq(memberships.tenantId, tenantId),
      eq(memberships.userId, userId),
      sql`${memberships.revokedAt} IS NULL`
    ),
    columns: { id: true, role: true, userId: true, tenantId: true },
  });
}

/** Active members of a tenant joined with user identity (for the team UI). */
export async function listMembersByTenant(tenantId: string) {
  return db
    .select({
      userId: memberships.userId,
      role: memberships.role,
      scopeType: memberships.scopeType,
      scopeLocationIdsJson: memberships.scopeLocationIdsJson,
      createdAt: memberships.createdAt,
      email: users.email,
      displayName: users.displayName,
      accountType: users.accountType,
    })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(and(eq(memberships.tenantId, tenantId), sql`${memberships.revokedAt} IS NULL`))
    .orderBy(asc(memberships.createdAt));
}

/** Active PIN operators of a tenant (for kiosk lock screen + Team operators tab). */
export async function listOperatorsByTenant(tenantId: string) {
  return db
    .select({
      userId: memberships.userId,
      role: memberships.role,
      scopeType: memberships.scopeType,
      scopeLocationIdsJson: memberships.scopeLocationIdsJson,
      createdAt: memberships.createdAt,
      displayName: users.displayName,
    })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.tenantId, tenantId),
        eq(users.accountType, "pin"),
        sql`${memberships.revokedAt} IS NULL`
      )
    )
    .orderBy(asc(users.displayName));
}

/** Soft-revoke the active membership for (tenant, user) by setting revokedAt. */
export async function revokeMembership(tenantId: string, userId: string, revokedAtIso: string) {
  await db
    .update(memberships)
    .set({ revokedAt: revokedAtIso })
    .where(
      and(
        eq(memberships.tenantId, tenantId),
        eq(memberships.userId, userId),
        sql`${memberships.revokedAt} IS NULL`
      )
    );
}

/** Change the role of the active membership for (tenant, user). */
export async function updateMembershipRole(
  tenantId: string,
  userId: string,
  role: NewMembership["role"]
) {
  await db
    .update(memberships)
    .set({ role })
    .where(
      and(
        eq(memberships.tenantId, tenantId),
        eq(memberships.userId, userId),
        sql`${memberships.revokedAt} IS NULL`
      )
    );
}

/** Change the location scope of the active membership for (tenant, user). SC4. */
export async function updateMembershipScope(
  tenantId: string,
  userId: string,
  scopeType: NewMembership["scopeType"],
  scopeLocationIdsJson: string | null
) {
  await db
    .update(memberships)
    .set({ scopeType, scopeLocationIdsJson })
    .where(
      and(
        eq(memberships.tenantId, tenantId),
        eq(memberships.userId, userId),
        sql`${memberships.revokedAt} IS NULL`
      )
    );
}

/** Count active owners of a tenant (to block removing/demoting the last one). */
export async function countActiveOwners(tenantId: string): Promise<number> {
  const rows = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.tenantId, tenantId),
        eq(memberships.role, "owner"),
        sql`${memberships.revokedAt} IS NULL`
      )
    );
  return rows.length;
}
