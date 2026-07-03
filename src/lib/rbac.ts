import type { SessionPayload } from "./session";
import { canApproveRequests } from "./session";
import { db } from "@/db";
import { memberships } from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { buildActorLocationScope, type ActorLocationScope } from "@/lib/location-scope";

/** Membership context exposed to API handlers, including the actor's location scope (SC1). */
export type MembershipContext = {
  membership: { id: string; role: string; tenantId: string; scope: ActorLocationScope };
  tenantId: string;
};

/**
 * Require that the user has an active membership for the given tenant.
 * Returns membership row (with role + location scope) or null (caller returns 403).
 */
export async function requireMembership(
  tenantId: string,
  session: SessionPayload
): Promise<MembershipContext | null> {
  const membership = await db.query.memberships.findFirst({
    where: and(
      eq(memberships.tenantId, tenantId),
      eq(memberships.userId, session.uid),
      isNull(memberships.revokedAt)
    ),
    columns: { id: true, role: true, tenantId: true, scopeType: true, scopeLocationIdsJson: true },
  });
  if (!membership) return null;
  return {
    membership: {
      id: membership.id,
      role: membership.role,
      tenantId: membership.tenantId,
      scope: buildActorLocationScope(membership.scopeType, membership.scopeLocationIdsJson),
    },
    tenantId: membership.tenantId,
  };
}

/**
 * Require that the user has one of the given roles in the tenant.
 * Call requireMembership first, then pass the membership.role here.
 */
export function requireRole(
  userRole: string,
  allowedRoles: readonly string[]
): boolean {
  return allowedRoles.includes(userRole);
}

/**
 * Require tenant membership AND one of the allowed roles (for API guards).
 * Returns membership context or null (caller returns 403).
 */
export async function requireTenantRole(
  tenantId: string,
  session: SessionPayload,
  allowedRoles: readonly string[]
): Promise<MembershipContext | null> {
  const ctx = await requireMembership(tenantId, session);
  if (!ctx) return null;
  if (!requireRole(ctx.membership.role, allowedRoles)) return null;
  return ctx;
}

/**
 * Check if the user can approve/reject access requests and PR entries for the tenant.
 */
export function requireApproverRole(userRole: string): boolean {
  return canApproveRequests(userRole);
}
