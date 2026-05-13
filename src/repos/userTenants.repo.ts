import { db } from "@/db";
import { memberships } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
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
