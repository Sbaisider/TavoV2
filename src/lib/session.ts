/**
 * Session payload stored in JWT (cookie tavo_session).
 * Used for auth/me and RBAC.
 */
export type SessionPayload = {
  uid: string;
  /** Alias for uid (backward compat) */
  userId?: string;
  email: string;
  name: string;
  tenantId: string;
  role: string;
  exp?: number;
  iat?: number;
};

/** Legacy alias for compatibility */
export type { SessionPayload as LegacySessionPayload };

export const STAFF_ROLES = ["owner", "admin", "manager", "staff"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(role: string): role is StaffRole {
  return STAFF_ROLES.includes(role as StaffRole);
}

export const APPROVER_ROLES: StaffRole[] = ["owner", "admin", "manager"];

export function canApproveRequests(role: string): boolean {
  return APPROVER_ROLES.includes(role as StaffRole);
}
