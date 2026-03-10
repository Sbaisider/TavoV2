import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { NewUser } from "@/db/schema";

const userColumns = {
  id: true,
  email: true,
  displayName: true,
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
} as const;

export async function createUser(data: NewUser) {
  await db.insert(users).values(data);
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
      ...(enabled ? { totpVerifiedAt: Date.now() } : { totpSecretEnc: null, totpVerifiedAt: null }),
    })
    .where(eq(users.id, userId));
}

export async function findByEmailVerifyTokenHash(tokenHash: string) {
  return db.query.users.findFirst({
    where: eq(users.emailVerifyTokenHash, tokenHash),
    columns: userColumns,
  });
}
