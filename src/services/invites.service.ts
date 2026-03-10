import { randomUUID } from "crypto";
import { hashToken } from "@/lib/tokens";
import { db } from "@/db";
import { memberships } from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import * as invitesRepo from "@/repos/invites.repo";
import type { NewInvite } from "@/db/schema";

const DEFAULT_MAX_USES = 1;
const DEFAULT_EXPIRY_DAYS = 7;

export type CreateInviteInput = {
  tenantId: string;
  email: string;
  role: string;
  createdByUserId: string;
  expiresInDays?: number;
};

export type CreateInviteResult =
  | { ok: true; id: string; token: string; inviteLink: string }
  | { ok: false; code: string; message: string };

export async function createInvite(
  input: CreateInviteInput,
  baseUrl: string
): Promise<CreateInviteResult> {
  const email = input.email.trim().toLowerCase();
  if (!email) return { ok: false, code: "VALIDATION_ERROR", message: "Email required" };
  const role = input.role as NewInvite["role"];
  const validRoles = ["owner", "admin", "manager", "staff", "cambusa", "pr", "customer"];
  if (!validRoles.includes(role)) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Invalid role" };
  }
  const expiresInDays = input.expiresInDays ?? DEFAULT_EXPIRY_DAYS;
  const now = Date.now();
  const expiresAt = now + expiresInDays * 24 * 60 * 60 * 1000;
  const id = randomUUID();
  const token = randomUUID() + randomUUID();
  const tokenHash = hashToken(token);
  await invitesRepo.createInvite({
    id,
    tenantId: input.tenantId,
    email,
    role,
    tokenHash,
    expiresAt,
    maxUses: DEFAULT_MAX_USES,
    usesCount: 0,
    revokedAt: null,
    createdAt: now,
    createdByUserId: input.createdByUserId,
  });
  const inviteLink = `${baseUrl}/inviti?token=${encodeURIComponent(token)}`;
  return { ok: true, id, token, inviteLink };
}

export type AcceptInviteInput = {
  token: string;
  userId: string;
  userEmail: string;
  emailVerified: boolean;
};

export type AcceptInviteResult =
  | { ok: true; tenantId: string; role: string }
  | { ok: false; code: string; message: string };

export async function acceptInvite(input: AcceptInviteInput): Promise<AcceptInviteResult> {
  const tokenHash = hashToken(input.token);
  const invite = await invitesRepo.findByTokenHash(tokenHash);
  if (!invite) return { ok: false, code: "INVITE_INVALID", message: "Link non valido" };
  if (invite.revokedAt != null) return { ok: false, code: "INVITE_REVOKED", message: "Invito revocato" };
  if (Number(invite.expiresAt) < Date.now()) return { ok: false, code: "INVITE_EXPIRED", message: "Invito scaduto" };
  if (invite.usesCount >= invite.maxUses) return { ok: false, code: "INVITE_USED", message: "Invito già utilizzato" };
  const inviteEmail = invite.email.trim().toLowerCase();
  const userEmail = input.userEmail.trim().toLowerCase();
  if (inviteEmail !== userEmail) return { ok: false, code: "EMAIL_MISMATCH", message: "L'email non corrisponde all'invito" };
  if (!input.emailVerified) return { ok: false, code: "EMAIL_NOT_VERIFIED", message: "Verifica l'email prima di accettare" };
  const existing = await db.query.memberships.findFirst({
    where: and(
      eq(memberships.tenantId, invite.tenantId),
      eq(memberships.userId, input.userId),
      isNull(memberships.revokedAt)
    ),
    columns: { id: true },
  });
  if (existing) {
    await invitesRepo.incrementUsesCount(invite.id, invite.usesCount);
    return { ok: true, tenantId: invite.tenantId, role: invite.role };
  }
  await db.insert(memberships).values({
    id: randomUUID(),
    tenantId: invite.tenantId,
    userId: input.userId,
    role: invite.role,
    scopeType: "ALL",
    scopeLocationIdsJson: null,
    createdAt: new Date().toISOString(),
    revokedAt: null,
  });
  await invitesRepo.incrementUsesCount(invite.id, invite.usesCount);
  return { ok: true, tenantId: invite.tenantId, role: invite.role };
}
