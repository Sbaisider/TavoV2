import "server-only";
/**
 * Gestione team del club (RBAC): elenco membri, invito, revoca membership,
 * cambio ruolo, inviti pendenti e revoca invito.
 *
 * Regole chiave:
 * - validazione ruolo assegnabile (no "customer");
 * - anti-escalation: solo un owner gestisce owner/admin (canManageTargetRole);
 * - protezione ultimo owner: non si può revocare/declassare l'unico titolare;
 * - audit best-effort su ogni mutazione (rbac.*);
 * - cross-tenant: tutte le query sono vincolate al tenantId passato dal route
 *   (già autorizzato), e gli invite/membership di altri tenant risultano NOT_FOUND.
 */
import { randomUUID } from "crypto";
import { hash } from "bcryptjs";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import type { NewMembership } from "@/db/schema";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as invitesRepo from "@/repos/invites.repo";
import * as usersRepo from "@/repos/users.repo";
import * as locationsRepo from "@/repos/locations.repo";
import { createInvite } from "@/services/invites.service";
import { sendInviteEmail } from "@/lib/mailer";
import { isAssignableClubRole, canManageTargetRole, roleLabelIt } from "@/lib/session";
import { serializeScopeLocationIds } from "@/lib/location-scope";
import { checkLimit } from "@/modules/core/entitlements/entitlements.service";

type Fail = { ok: false; code: string; message: string };

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PIN_RE = /^\d{4,6}$/;
const SALT_ROUNDS = 10;

/** Optional location-scope assignment carried by invite / role-change / operator-create flows. */
export type ScopeAssignmentInput = {
  scopeType?: "ALL" | "LIMITED" | string | null;
  scopeLocationIds?: string[] | null;
};

export type ResolvedScope = { scopeType: "ALL" | "LIMITED"; scopeLocationIdsJson: string | null };

/**
 * Normalize + validate a scope assignment for a write. LIMITED requires at least one
 * location, and every location id must belong to the tenant. Anything else → ALL.
 */
export async function resolveScopeForWrite(
  tenantId: string,
  input: ScopeAssignmentInput
): Promise<{ ok: true; scope: ResolvedScope } | Fail> {
  if (input.scopeType !== "LIMITED") {
    return { ok: true, scope: { scopeType: "ALL", scopeLocationIdsJson: null } };
  }
  const ids = Array.from(
    new Set((input.scopeLocationIds ?? []).map((x) => String(x).trim()).filter(Boolean))
  );
  if (ids.length === 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Seleziona almeno una sede per l'accesso limitato",
    };
  }
  const tenantLocations = await locationsRepo.listByTenantId(tenantId);
  const validIds = new Set(tenantLocations.map((l) => l.id));
  for (const id of ids) {
    if (!validIds.has(id)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        message: "Una o più sedi selezionate non appartengono al club",
      };
    }
  }
  return { ok: true, scope: { scopeType: "LIMITED", scopeLocationIdsJson: serializeScopeLocationIds(ids) } };
}

export async function recordTenantEvent(input: {
  tenantId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLog).values({
      id: randomUUID(),
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metaJson: input.meta ? JSON.stringify(input.meta) : "{}",
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("[members.service] audit failed (best-effort)", { action: input.action, err });
  }
}

/** Membri attivi del club con identità utente (per la UI team). */
export async function listMembers(tenantId: string) {
  return userTenantsRepo.listMembersByTenant(tenantId);
}

/** Inviti aperti (non revocati, non scaduti, ancora utilizzabili) del club. */
export async function listPendingInvites(tenantId: string) {
  const rows = await invitesRepo.listOpenByTenant(tenantId, Date.now());
  return rows
    .filter((i) => i.usesCount < i.maxUses)
    .map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      scopeType: i.scopeType,
      scopeLocationIdsJson: i.scopeLocationIdsJson,
      expiresAt: i.expiresAt,
      createdAt: i.createdAt,
    }));
}

export type InviteMemberInput = {
  tenantId: string;
  clubName: string;
  email: string;
  role: string;
  actorUserId: string;
  actorRole: string;
  baseUrl: string;
} & ScopeAssignmentInput;

export type InviteMemberResult =
  | { ok: true; inviteId: string; inviteLink: string; emailSent: boolean }
  | Fail;

export async function inviteMember(input: InviteMemberInput): Promise<InviteMemberResult> {
  const email = input.email.trim().toLowerCase();
  if (!email || !EMAIL_RE.test(email)) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Email non valida" };
  }
  // TS-1.1 (G-02): limite utenti del piano (membri attivi del tenant).
  const memberCount = (await userTenantsRepo.listMembersByTenant(input.tenantId)).length;
  const usersLimit = await checkLimit(input.tenantId, "users.max", memberCount);
  if (!usersLimit.ok) {
    return { ok: false, code: usersLimit.code, message: "Limite di utenti del piano raggiunto" };
  }
  if (!isAssignableClubRole(input.role)) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Ruolo non valido" };
  }
  if (!canManageTargetRole(input.actorRole, input.role)) {
    return { ok: false, code: "FORBIDDEN", message: "Non puoi assegnare questo ruolo" };
  }
  const resolvedScope = await resolveScopeForWrite(input.tenantId, input);
  if (!resolvedScope.ok) return resolvedScope;
  // Già membro attivo del club?
  const existingUser = await usersRepo.findByEmail(email);
  if (existingUser) {
    const existingMembership = await userTenantsRepo.findActiveMembership(input.tenantId, existingUser.id);
    if (existingMembership) {
      return { ok: false, code: "ALREADY_MEMBER", message: "Questo utente è già membro del club" };
    }
  }
  // Invito aperto già esistente per questa email?
  const open = await invitesRepo.listOpenByTenant(input.tenantId, Date.now());
  if (open.some((i) => i.email.trim().toLowerCase() === email && i.usesCount < i.maxUses)) {
    return { ok: false, code: "INVITE_EXISTS", message: "Esiste già un invito attivo per questa email" };
  }

  const created = await createInvite(
    {
      tenantId: input.tenantId,
      email,
      role: input.role,
      createdByUserId: input.actorUserId,
      scopeType: resolvedScope.scope.scopeType,
      scopeLocationIdsJson: resolvedScope.scope.scopeLocationIdsJson,
    },
    input.baseUrl
  );
  if (!created.ok) return { ok: false, code: created.code, message: created.message };

  await recordTenantEvent({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "rbac.invite_created",
    entityType: "invite",
    entityId: created.id,
    meta: {
      email,
      role: input.role,
      scopeType: resolvedScope.scope.scopeType,
      scopeLocationIdsJson: resolvedScope.scope.scopeLocationIdsJson,
    },
  });

  const mail = await sendInviteEmail({
    to: email,
    inviteLink: created.inviteLink,
    clubName: input.clubName,
    roleLabel: roleLabelIt(input.role),
  });

  return { ok: true, inviteId: created.id, inviteLink: created.inviteLink, emailSent: mail.sent };
}

export type RevokeMembershipInput = {
  tenantId: string;
  targetUserId: string;
  actorUserId: string;
  actorRole: string;
};

export async function revokeMembership(
  input: RevokeMembershipInput
): Promise<{ ok: true } | Fail> {
  const target = await userTenantsRepo.findActiveMembership(input.tenantId, input.targetUserId);
  if (!target) return { ok: false, code: "NOT_FOUND", message: "Membro non trovato" };
  if (!canManageTargetRole(input.actorRole, target.role)) {
    return { ok: false, code: "FORBIDDEN", message: "Non puoi revocare questo membro" };
  }
  if (target.role === "owner") {
    const owners = await userTenantsRepo.countActiveOwners(input.tenantId);
    if (owners <= 1) {
      return { ok: false, code: "LAST_OWNER", message: "Non puoi revocare l'unico titolare del club" };
    }
  }
  await userTenantsRepo.revokeMembership(input.tenantId, input.targetUserId, new Date().toISOString());
  await recordTenantEvent({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "rbac.member_revoked",
    entityType: "membership",
    entityId: input.targetUserId,
    meta: { role: target.role },
  });
  return { ok: true };
}

export type ChangeMemberRoleInput = {
  tenantId: string;
  targetUserId: string;
  newRole: string;
  actorUserId: string;
  actorRole: string;
} & ScopeAssignmentInput;

/**
 * Change a member's role and/or location scope (SC4). Scope is updated only when
 * `scopeType` is explicitly provided; a role-only change leaves scope untouched and vice
 * versa. Each mutation emits its own audit event (rbac.role_changed / rbac.scope_changed).
 */
export async function changeMemberRole(
  input: ChangeMemberRoleInput
): Promise<{ ok: true } | Fail> {
  if (!isAssignableClubRole(input.newRole)) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Ruolo non valido" };
  }
  const target = await userTenantsRepo.findActiveMembership(input.tenantId, input.targetUserId);
  if (!target) return { ok: false, code: "NOT_FOUND", message: "Membro non trovato" };
  // L'attore deve poter gestire sia il ruolo attuale sia quello nuovo.
  if (
    !canManageTargetRole(input.actorRole, target.role) ||
    !canManageTargetRole(input.actorRole, input.newRole)
  ) {
    return { ok: false, code: "FORBIDDEN", message: "Non puoi assegnare questo ruolo" };
  }

  const roleChanges = target.role !== input.newRole;
  const scopeProvided = input.scopeType !== undefined && input.scopeType !== null;

  let resolvedScope: ResolvedScope | null = null;
  if (scopeProvided) {
    const r = await resolveScopeForWrite(input.tenantId, input);
    if (!r.ok) return r;
    resolvedScope = r.scope;
  }

  if (!roleChanges && !resolvedScope) return { ok: true };

  if (roleChanges && target.role === "owner" && input.newRole !== "owner") {
    const owners = await userTenantsRepo.countActiveOwners(input.tenantId);
    if (owners <= 1) {
      return { ok: false, code: "LAST_OWNER", message: "Non puoi declassare l'unico titolare del club" };
    }
  }

  if (roleChanges) {
    await userTenantsRepo.updateMembershipRole(
      input.tenantId,
      input.targetUserId,
      input.newRole as NewMembership["role"]
    );
    await recordTenantEvent({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: "rbac.role_changed",
      entityType: "membership",
      entityId: input.targetUserId,
      meta: { from: target.role, to: input.newRole },
    });
  }

  if (resolvedScope) {
    await userTenantsRepo.updateMembershipScope(
      input.tenantId,
      input.targetUserId,
      resolvedScope.scopeType,
      resolvedScope.scopeLocationIdsJson
    );
    await recordTenantEvent({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: "rbac.scope_changed",
      entityType: "membership",
      entityId: input.targetUserId,
      meta: {
        scopeType: resolvedScope.scopeType,
        scopeLocationIdsJson: resolvedScope.scopeLocationIdsJson,
      },
    });
  }

  return { ok: true };
}

export type RevokeInviteInput = {
  tenantId: string;
  inviteId: string;
  actorUserId: string;
  actorRole: string;
};

export async function revokePendingInvite(
  input: RevokeInviteInput
): Promise<{ ok: true } | Fail> {
  const invite = await invitesRepo.findById(input.inviteId);
  if (!invite || invite.tenantId !== input.tenantId) {
    return { ok: false, code: "NOT_FOUND", message: "Invito non trovato" };
  }
  if (invite.revokedAt != null) return { ok: true }; // idempotente
  if (!canManageTargetRole(input.actorRole, invite.role)) {
    return { ok: false, code: "FORBIDDEN", message: "Non puoi revocare questo invito" };
  }
  await invitesRepo.revokeInvite(invite.id, Date.now());
  await recordTenantEvent({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "rbac.invite_revoked",
    entityType: "invite",
    entityId: invite.id,
    meta: { email: invite.email, role: invite.role },
  });
  return { ok: true };
}

/* ============================================================
 * Operatori PIN (kiosk POS) — creazione e reset, gestiti dagli approver.
 * Un operatore è una riga users (account_type='pin') + membership.
 * ============================================================ */

export type CreatePinOperatorInput = {
  tenantId: string;
  name: string;
  role: string;
  pin: string;
  actorUserId: string;
  actorRole: string;
} & ScopeAssignmentInput;

export async function createPinOperator(
  input: CreatePinOperatorInput
): Promise<{ ok: true; userId: string } | Fail> {
  const name = input.name.trim();
  if (name.length < 2) return { ok: false, code: "VALIDATION_ERROR", message: "Nome troppo corto" };
  if (!isAssignableClubRole(input.role)) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Ruolo non valido" };
  }
  if (!canManageTargetRole(input.actorRole, input.role)) {
    return { ok: false, code: "FORBIDDEN", message: "Non puoi assegnare questo ruolo" };
  }
  if (!PIN_RE.test(input.pin)) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Il PIN deve avere 4-6 cifre" };
  }
  // TS-1.1 (G-02): limite operatori PIN del piano (membri con account pin).
  const operatorCount = (await userTenantsRepo.listMembersByTenant(input.tenantId)).filter(
    (m) => m.accountType === "pin"
  ).length;
  const staffLimit = await checkLimit(input.tenantId, "staff.max", operatorCount);
  if (!staffLimit.ok) {
    return { ok: false, code: staffLimit.code, message: "Limite di operatori del piano raggiunto" };
  }
  const resolvedScope = await resolveScopeForWrite(input.tenantId, input);
  if (!resolvedScope.ok) return resolvedScope;
  const userId = randomUUID();
  const email = `pin.${userId}@pin.local`;
  const pinHash = await hash(input.pin, SALT_ROUNDS);
  // Sentinella non recuperabile: nessuno conosce questo valore → password-login impossibile.
  const passwordHash = await hash(`${randomUUID()}${randomUUID()}`, SALT_ROUNDS);
  const nowIso = new Date().toISOString();

  await usersRepo.createPinUser({ id: userId, email, displayName: name, pinHash, passwordHash, createdAt: nowIso });
  await userTenantsRepo.createMembership({
    id: randomUUID(),
    tenantId: input.tenantId,
    userId,
    role: input.role as NewMembership["role"],
    scopeType: resolvedScope.scope.scopeType,
    scopeLocationIdsJson: resolvedScope.scope.scopeLocationIdsJson,
    createdAt: nowIso,
    revokedAt: null,
  });
  await recordTenantEvent({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "rbac.operator_created",
    entityType: "membership",
    entityId: userId,
    meta: { name, role: input.role },
  });
  return { ok: true, userId };
}

export type ResetOperatorPinInput = {
  tenantId: string;
  targetUserId: string;
  pin: string;
  actorUserId: string;
  actorRole: string;
};

export async function resetOperatorPin(
  input: ResetOperatorPinInput
): Promise<{ ok: true } | Fail> {
  if (!PIN_RE.test(input.pin)) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Il PIN deve avere 4-6 cifre" };
  }
  const target = await userTenantsRepo.findActiveMembership(input.tenantId, input.targetUserId);
  if (!target) return { ok: false, code: "NOT_FOUND", message: "Operatore non trovato" };
  const user = await usersRepo.findById(input.targetUserId);
  if (!user || user.accountType !== "pin") {
    return { ok: false, code: "NOT_FOUND", message: "Operatore non trovato" };
  }
  if (!canManageTargetRole(input.actorRole, target.role)) {
    return { ok: false, code: "FORBIDDEN", message: "Non puoi gestire questo operatore" };
  }
  await usersRepo.setPinHash(input.targetUserId, await hash(input.pin, SALT_ROUNDS));
  await recordTenantEvent({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "rbac.operator_pin_reset",
    entityType: "membership",
    entityId: input.targetUserId,
  });
  return { ok: true };
}
