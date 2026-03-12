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

/**
 * Roles allowed to perform floorplan configuration (club-side): list, edit, duplicate,
 * request template assignment. Per Phase 2 spec: owner and manager only; admin is excluded.
 * Platform admin remains separate (template creation, request review, assignment).
 */
export const FLOORPLAN_CONFIG_ROLES = ["owner", "manager"] as const;
export type FloorplanConfigRole = (typeof FLOORPLAN_CONFIG_ROLES)[number];

/**
 * Roles allowed to perform serata operational actions (open/close, create event).
 * Per TAVO_SYSTEM_SPEC §8.7 and §15.1–15.2: only Owner and Manager.
 */
export const SERATA_OPERATIONAL_ROLES = ["owner", "manager"] as const;
export type SerataOperationalRole = (typeof SERATA_OPERATIONAL_ROLES)[number];

/**
 * Roles allowed to create table reservations (Tavoli). Same set as floorplan config:
 * owner and manager only. Used for POST /api/club/[clubSlug]/reservations and UI canManage.
 */
export const RESERVATION_CREATE_ROLES = ["owner", "manager"] as const;
export type ReservationCreateRole = (typeof RESERVATION_CREATE_ROLES)[number];

/**
 * Roles allowed to edit live table status/details on the active event floorplan (Step 8).
 * Owner, manager, cassa. Enforced on PATCH /api/club/[clubSlug]/live-tables/[venueTableId].
 */
export const LIVE_TABLE_EDIT_ROLES = ["owner", "manager", "cassa"] as const;
export type LiveTableEditRole = (typeof LIVE_TABLE_EDIT_ROLES)[number];

export function canApproveRequests(role: string): boolean {
  return APPROVER_ROLES.includes(role as StaffRole);
}
