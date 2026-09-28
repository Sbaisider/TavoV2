import "server-only";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { NewUser } from "@/db/schema";

const userColumns = {
  id: true,
  email: true,
  displayName: true,
  phone: true,
  passwordHash: true,
  createdAt: true,
  disabledAt: true,
  emailVerifiedAt: true,
  emailVerifyTokenHash: true,
  emailVerifyTokenExpiresAt: true,
  totpEnabled: true,
  totpSecretEnc: true,
  totpVerifiedAt: true,
  failedLoginCount: true,
  lockedUntil: true,
  lastLoginAt: true,
  marketingOptInAt: true,
  tokensValidAfter: true,
  lastTotpStep: true,
  accountType: true,
  pinHash: true,
} as const;

export async function createUser(data: NewUser) {
  await db.insert(users).values(data);
}

/**
 * Crea un operatore PIN (account_type='pin'): email sintetica non utilizzabile per
 * login, passwordHash sentinella (mai verificabile), pinHash bcrypt. Niente verifica
 * email (emailVerifiedAt null). Il login email/password non lo trova mai.
 */
export async function createPinUser(data: {
  id: string;
  email: string;
  displayName: string;
  pinHash: string;
  passwordHash: string;
  createdAt: string;
}) {
  await db.insert(users).values({
    id: data.id,
    email: data.email,
    passwordHash: data.passwordHash,
    displayName: data.displayName,
    createdAt: data.createdAt,
    accountType: "pin",
    pinHash: data.pinHash,
    emailVerifiedAt: null,
  });
}

export async function setPinHash(userId: string, pinHash: string) {
  await db.update(users).set({ pinHash }).where(eq(users.id, userId));
}

export async function findByEmail(email: string) {
  return db.query.users.findFirst({
    where: eq(users.email, email),
    columns: userColumns,
  });
}

export async function findById(id: string) {
  return db.query.users.findFirst({
    where: eq(users.id, id),
    columns: userColumns,
  });
}

export async function updateEmailVerification(
  userId: string,
  data: {
    emailVerifiedAt: number | null;
    emailVerifyTokenHash?: string | null;
    emailVerifyTokenExpiresAt?: number | null;
  }
) {
  await db
    .update(users)
    .set({
      emailVerifiedAt: data.emailVerifiedAt,
      ...(data.emailVerifyTokenHash !== undefined && { emailVerifyTokenHash: data.emailVerifyTokenHash }),
      ...(data.emailVerifyTokenExpiresAt !== undefined && { emailVerifyTokenExpiresAt: data.emailVerifyTokenExpiresAt }),
    })
    .where(eq(users.id, userId));
}

export async function setEmailVerifyToken(
  userId: string,
  tokenHash: string,
  expiresAt: number
) {
  await db
    .update(users)
    .set({
      emailVerifyTokenHash: tokenHash,
      emailVerifyTokenExpiresAt: expiresAt,
    })
    .where(eq(users.id, userId));
}

export async function incrementFailedLogin(userId: string) {
  const row = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { failedLoginCount: true },
  });
  if (!row) return;
  const next = (row.failedLoginCount ?? 0) + 1;
  await db
    .update(users)
    .set({
      failedLoginCount: next,
      lockedUntil: next >= 5 ? Date.now() + 15 * 60 * 1000 : undefined,
    })
    .where(eq(users.id, userId));
}

/**
 * Session revocation: invalida tutte le sessioni JWT emesse PRIMA di `atMs`.
 * I guard node-side rifiutano i token con iat(ms) < tokens_valid_after.
 * Chiamato su reset/cambio password, disabilitazione 2FA e cancellazione account.
 */
export async function bumpTokensValidAfter(userId: string, atMs: number) {
  await db.update(users).set({ tokensValidAfter: atMs }).where(eq(users.id, userId));
}

/** Anti-replay TOTP: registra l'ultimo timestep (epoch/30s) consumato con successo. */
export async function setLastTotpStep(userId: string, step: number) {
  await db.update(users).set({ lastTotpStep: step }).where(eq(users.id, userId));
}

export async function resetFailedLoginAndSetLastLogin(userId: string) {
  await db
    .update(users)
    .set({
      failedLoginCount: 0,
      lockedUntil: null,
      lastLoginAt: Date.now(),
    })
    .where(eq(users.id, userId));
}

export async function setTotpSecret(userId: string, secretEnc: string | null) {
  await db
    .update(users)
    .set({
      totpSecretEnc: secretEnc,
      totpEnabled: false,
      totpVerifiedAt: null,
    })
    .where(eq(users.id, userId));
}

export async function setTotpEnabled(userId: string, enabled: boolean) {
  await db
    .update(users)
    .set({
      totpEnabled: enabled,
      ...(enabled
        ? { totpVerifiedAt: Date.now() }
        : { totpSecretEnc: null, totpVerifiedAt: null, lastTotpStep: null }),
    })
    .where(eq(users.id, userId));
}

export async function findByEmailVerifyTokenHash(tokenHash: string) {
  return db.query.users.findFirst({
    where: eq(users.emailVerifyTokenHash, tokenHash),
    columns: userColumns,
  });
}

export async function updatePassword(userId: string, passwordHash: string) {
  await db
    .update(users)
    .set({
      passwordHash,
      // Reset lockout: una password reset andata a buon fine deve sbloccare l'account.
      failedLoginCount: 0,
      lockedUntil: null,
    })
    .where(eq(users.id, userId));
}

/**
 * Marca l'email come verificata immediatamente (usato in OAuth signup quando il
 * provider conferma email_verified=true).
 */
export async function markEmailVerified(userId: string, verifiedAtMs: number) {
  await db
    .update(users)
    .set({
      emailVerifiedAt: verifiedAtMs,
      emailVerifyTokenHash: null,
      emailVerifyTokenExpiresAt: null,
    })
    .where(eq(users.id, userId));
}

/**
 * Aggiorna i campi di profilo modificabili dall'utente.
 * displayName: trim + min 1; phone: opzionale (null per rimuovere).
 */
export async function updateProfile(
  userId: string,
  data: { displayName?: string; phone?: string | null }
) {
  const patch: Record<string, unknown> = {};
  if (data.displayName !== undefined) patch.displayName = data.displayName;
  if (data.phone !== undefined) patch.phone = data.phone;
  if (Object.keys(patch).length === 0) return;
  await db.update(users).set(patch).where(eq(users.id, userId));
}

/**
 * Soft delete: imposta disabledAt = now. La login fallisce poi con
 * "Account disabilitato". Niente cancellazione hard per integrita' FK.
 */
export async function softDelete(userId: string, atIso: string) {
  await db.update(users).set({ disabledAt: atIso }).where(eq(users.id, userId));
}

/**
 * Aggiorna l'email dell'utente. Chiamato solo da confirmEmailChange dopo
 * verifica del token via link al nuovo indirizzo.
 * Setta anche emailVerifiedAt = now (la verifica e' implicita nel flow).
 */
export async function updateEmail(userId: string, newEmail: string) {
  await db
    .update(users)
    .set({
      email: newEmail,
      emailVerifiedAt: Date.now(),
      emailVerifyTokenHash: null,
      emailVerifyTokenExpiresAt: null,
    })
    .where(eq(users.id, userId));
}
