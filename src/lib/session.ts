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
  /**
   * Claim di piattaforma: true solo se l'utente era in platform_admins al momento
   * dell'emissione del token. L'accesso a /app/admin e /api/admin dipende SOLO da
   * questa claim (mai dal ruolo di tenant), ricontrollata lato node sul DB.
   */
  pa?: boolean;
  /** Come è stata ottenuta la sessione. 'pin' = operatore su dispositivo kiosk. */
  via?: "password" | "oauth" | "pin";
  /** Id del dispositivo che ha emesso la sessione operatore (solo via='pin'). */
  deviceId?: string;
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

/**
 * Ruoli che possono leggere i dati finanziari del club: report incassi
 * (event-revenue), pagamenti, analytics e report di magazzino (TS-0.1).
 * Composizione iniziale proposta dalla roadmap: owner, admin, manager.
 * L'inclusione di "cassa" si valida col pilota dopo il rilascio dell'hotfix.
 */
export const FINANCE_READ_ROLES = ["owner", "admin", "manager"] as const;
export type FinanceReadRole = (typeof FINANCE_READ_ROLES)[number];

/**
 * Ruoli assegnabili a un membro del club tramite invito o cambio ruolo (RBAC team).
 * Esclude "customer" (default del tenant personale dell'utente, non un ruolo staff del locale).
 */
export const ASSIGNABLE_CLUB_ROLES = [
  "owner",
  "admin",
  "manager",
  "staff",
  "cambusa",
  "cassa",
  "pr",
] as const;
export type AssignableClubRole = (typeof ASSIGNABLE_CLUB_ROLES)[number];

export function isAssignableClubRole(role: string): role is AssignableClubRole {
  return (ASSIGNABLE_CLUB_ROLES as readonly string[]).includes(role);
}

/**
 * Ruoli privilegiati: solo un owner può crearli, assegnarli, modificarli o revocarli.
 * Previene l'escalation — un manager/admin non può promuovere o revocare un owner/admin.
 */
const PRIVILEGED_ROLES = ["owner", "admin"] as const;

/**
 * Può `actorRole` gestire (invitare / cambiare ruolo / revocare) un membro che ha
 * o avrà `targetRole`?
 * - target owner/admin → richiede actor === owner;
 * - altri ruoli staff → basta un approver (owner/admin/manager).
 */
export function canManageTargetRole(actorRole: string, targetRole: string): boolean {
  const targetPrivileged = (PRIVILEGED_ROLES as readonly string[]).includes(targetRole);
  if (targetPrivileged) return actorRole === "owner";
  return canApproveRequests(actorRole);
}

/** Etichette ruolo in italiano per UI ed email. */
export const ROLE_LABELS_IT: Record<string, string> = {
  owner: "Titolare",
  admin: "Amministratore",
  manager: "Manager",
  staff: "Staff",
  cambusa: "Cambusa",
  cassa: "Cassa",
  pr: "PR",
  customer: "Cliente",
};

export function roleLabelIt(role: string): string {
  return ROLE_LABELS_IT[role] ?? role;
}
