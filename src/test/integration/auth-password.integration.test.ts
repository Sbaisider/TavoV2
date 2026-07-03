/**
 * Integration: password reset + change password + SESSION REVOCATION.
 *
 * Covers (asserting ACTUAL service behavior in src/services/auth.service.ts):
 *  - requestPasswordReset: existing user -> void + password_reset_tokens row + mailer called
 *    with resetUrl; non-existent email -> void, NO token row, NO mail (anti-enumeration).
 *  - resetPassword: happy (new pw logs in, old fails), one-shot (token reuse -> INVALID),
 *    expired token -> INVALID, a second outstanding token invalidated after a reset.
 *  - changePassword: wrong current -> INVALID_CREDENTIALS; new==current -> VALIDATION_ERROR;
 *    happy -> old pw login fails, new works.
 *  - SESSION REVOCATION via @/lib/auth-guards.isSessionRevoked: resetPassword + changePassword
 *    bump tokens_valid_after; a session issued a few seconds earlier is revoked, a same-second
 *    one is not.
 *
 * DB: vitest-setup clones data/sqlite.db -> tavo-reservations-integration.db and sets
 * DATABASE_URL before any @/db import (see guard in beforeAll).
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { randomUUID } from "crypto";
import { hash } from "bcryptjs";

// --- Mailer mock: capture sent emails (resetUrl token) via vi.hoisted ---
const mailbox = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>> }));
vi.mock("@/lib/mailer", () => ({
  sendVerificationEmail: async (a: Record<string, unknown>) => {
    mailbox.calls.push({ kind: "verification", ...a });
    return { sent: true };
  },
  sendPasswordResetEmail: async (a: Record<string, unknown>) => {
    mailbox.calls.push({ kind: "passwordReset", ...a });
    return { sent: true };
  },
  sendEmailChangeVerificationEmail: async (a: Record<string, unknown>) => {
    mailbox.calls.push({ kind: "emailChange", ...a });
    return { sent: true };
  },
}));

import {
  requestPasswordReset,
  resetPassword,
  changePassword,
  login,
  AuthError,
  AuthErrorCode,
} from "@/services/auth.service";
import { isSessionRevoked } from "@/lib/auth-guards";
import type { SessionPayload } from "@/lib/session";
import { db } from "@/db";
import { passwordResetTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import * as usersRepo from "@/repos/users.repo";
import * as passwordResetTokensRepo from "@/repos/passwordResetTokens.repo";
import { hashToken } from "@/lib/tokens";

/** Direct verified, login-able user (no double opt-in flow needed). */
async function makeVerifiedUser(email: string, password: string): Promise<string> {
  const id = randomUUID();
  await usersRepo.createUser({
    id,
    email,
    passwordHash: await hash(password, 10),
    displayName: "Test",
    createdAt: new Date().toISOString(),
    emailVerifiedAt: Date.now(),
    totpEnabled: false,
    failedLoginCount: 0,
  });
  return id;
}

/** UNIQUE email per case: the clone DB may already contain users; email is UNIQUE. */
function uniqueEmail(): string {
  return `u-${randomUUID()}@test.local`;
}

/** Extract the plaintext token from the last password-reset mail's resetUrl (?token=...). */
function lastResetToken(): string {
  const last = mailbox.calls.at(-1);
  expect(last).toBeDefined();
  expect(last!.kind).toBe("passwordReset");
  const url = new URL(last!.resetUrl as string);
  const token = url.searchParams.get("token");
  expect(token).toBeTruthy();
  return token!;
}

/** Insert a password-reset token row directly; returns the plaintext token. */
async function insertResetToken(
  userId: string,
  opts: { expiresAt: number; usedAt?: number | null }
): Promise<string> {
  const token = `tok-${randomUUID()}${randomUUID()}`.replace(/-/g, "");
  await passwordResetTokensRepo.createToken({
    id: randomUUID(),
    userId,
    tokenHash: hashToken(token),
    expiresAt: opts.expiresAt,
    usedAt: opts.usedAt ?? null,
    createdAt: Date.now(),
  });
  return token;
}

function buildSession(uid: string, email: string, iatSec: number): SessionPayload {
  return { uid, email, name: "Test", tenantId: "system", role: "customer", iat: iatSec };
}

describe("auth — password reset + change + session revocation", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error(
        "Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db → tavo-reservations-integration.db)."
      );
    }
  });

  beforeEach(() => {
    mailbox.calls.splice(0);
  });

  /* ---------------------------------------------------------------- */
  /* requestPasswordReset                                              */
  /* ---------------------------------------------------------------- */

  it("requestPasswordReset (existing user): returns void, creates a token row, emails resetUrl", async () => {
    const email = uniqueEmail();
    const userId = await makeVerifiedUser(email, "Original-Pass-1");

    const ret = await requestPasswordReset({ email });
    expect(ret).toBeUndefined();

    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, userId));
    expect(rows.length).toBe(1);
    expect(rows[0]?.usedAt).toBeNull();

    expect(mailbox.calls.length).toBe(1);
    const mail = mailbox.calls.at(-1)!;
    expect(mail.kind).toBe("passwordReset");
    expect(mail.to).toBe(email);
    expect(typeof mail.resetUrl).toBe("string");
    // The emailed resetUrl carries a token whose hash matches the stored row.
    const token = lastResetToken();
    expect(hashToken(token)).toBe(rows[0]?.tokenHash);
  });

  it("requestPasswordReset (non-existent email): void, NO token row, NO mail (anti-enumeration)", async () => {
    const email = uniqueEmail(); // never created

    const ret = await requestPasswordReset({ email });
    expect(ret).toBeUndefined();

    // No user => no token rows could reference one for this email; assert no mail sent.
    expect(mailbox.calls.length).toBe(0);

    const user = await usersRepo.findByEmail(email);
    expect(user).toBeUndefined();
  });

  /* ---------------------------------------------------------------- */
  /* resetPassword                                                     */
  /* ---------------------------------------------------------------- */

  it("resetPassword (happy): new password works on login, old password fails", async () => {
    const email = uniqueEmail();
    const oldPassword = "Original-Pass-2";
    const newPassword = "Brand-New-Pass-2";
    await makeVerifiedUser(email, oldPassword);

    await requestPasswordReset({ email });
    const token = lastResetToken();

    await expect(resetPassword({ token, newPassword })).resolves.toBeUndefined();

    // New password logs in.
    const ok = await login({ email, password: newPassword });
    expect("sessionToken" in ok ? ok.sessionToken : undefined).toBeTruthy();

    // Old password rejected.
    await expect(login({ email, password: oldPassword })).rejects.toMatchObject({
      code: AuthErrorCode.INVALID_CREDENTIALS,
    });
  });

  it("resetPassword (one-shot): reusing the same token throws PASSWORD_RESET_TOKEN_INVALID", async () => {
    const email = uniqueEmail();
    await makeVerifiedUser(email, "Original-Pass-3");

    await requestPasswordReset({ email });
    const token = lastResetToken();

    await expect(resetPassword({ token, newPassword: "First-Reset-3" })).resolves.toBeUndefined();

    let err: unknown;
    try {
      await resetPassword({ token, newPassword: "Second-Reset-3" });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).code).toBe(AuthErrorCode.PASSWORD_RESET_TOKEN_INVALID);
  });

  it("resetPassword (expired token): throws PASSWORD_RESET_TOKEN_INVALID", async () => {
    const email = uniqueEmail();
    await makeVerifiedUser(email, "Original-Pass-4");

    // Directly insert an already-expired token (requestPasswordReset always uses 1h).
    const token = await insertResetToken(await usersRepo.findByEmail(email).then((u) => u!.id), {
      expiresAt: Date.now() - 60_000,
    });

    await expect(resetPassword({ token, newPassword: "New-Pass-4" })).rejects.toMatchObject({
      code: AuthErrorCode.PASSWORD_RESET_TOKEN_INVALID,
    });
  });

  it("resetPassword invalidates a second outstanding token for the same user", async () => {
    const email = uniqueEmail();
    const userId = await makeVerifiedUser(email, "Original-Pass-5");

    // First outstanding token (used to perform the reset).
    await requestPasswordReset({ email });
    const tokenA = lastResetToken();

    // Second outstanding token, still valid, created independently.
    const tokenB = await insertResetToken(userId, { expiresAt: Date.now() + 60 * 60 * 1000 });

    // Perform the reset with token A.
    await expect(resetPassword({ token: tokenA, newPassword: "Reset-With-A-5" })).resolves.toBeUndefined();

    // Token B must now be invalidated (invalidateAllForUser bumps used_at).
    const rowB = await passwordResetTokensRepo.findByTokenHash(hashToken(tokenB));
    expect(rowB?.usedAt).not.toBeNull();

    await expect(resetPassword({ token: tokenB, newPassword: "Reset-With-B-5" })).rejects.toMatchObject({
      code: AuthErrorCode.PASSWORD_RESET_TOKEN_INVALID,
    });
  });

  /* ---------------------------------------------------------------- */
  /* changePassword                                                    */
  /* ---------------------------------------------------------------- */

  it("changePassword (wrong current): throws INVALID_CREDENTIALS", async () => {
    const email = uniqueEmail();
    const userId = await makeVerifiedUser(email, "Original-Pass-6");

    await expect(
      changePassword(userId, { currentPassword: "Wrong-Current-6", newPassword: "New-Pass-6" })
    ).rejects.toMatchObject({ code: AuthErrorCode.INVALID_CREDENTIALS });
  });

  it("changePassword (new == current): throws VALIDATION_ERROR", async () => {
    const email = uniqueEmail();
    const password = "Same-Pass-7";
    const userId = await makeVerifiedUser(email, password);

    await expect(
      changePassword(userId, { currentPassword: password, newPassword: password })
    ).rejects.toMatchObject({ code: AuthErrorCode.VALIDATION_ERROR });
  });

  it("changePassword (happy): old password login fails, new works", async () => {
    const email = uniqueEmail();
    const oldPassword = "Original-Pass-8";
    const newPassword = "Brand-New-Pass-8";
    const userId = await makeVerifiedUser(email, oldPassword);

    await expect(
      changePassword(userId, { currentPassword: oldPassword, newPassword })
    ).resolves.toBeUndefined();

    const ok = await login({ email, password: newPassword });
    expect("sessionToken" in ok ? ok.sessionToken : undefined).toBeTruthy();

    await expect(login({ email, password: oldPassword })).rejects.toMatchObject({
      code: AuthErrorCode.INVALID_CREDENTIALS,
    });
  });

  /* ---------------------------------------------------------------- */
  /* SESSION REVOCATION (isSessionRevoked)                             */
  /* ---------------------------------------------------------------- */

  it("resetPassword bumps tokens_valid_after: older session revoked, same-second session not", async () => {
    const email = uniqueEmail();
    const userId = await makeVerifiedUser(email, "Original-Pass-9");

    await requestPasswordReset({ email });
    const token = lastResetToken();

    // Build sessions relative to the bump moment (iat in SECONDS).
    const nowSec = Math.floor(Date.now() / 1000);
    const oldSession = buildSession(userId, email, nowSec - 5);

    await resetPassword({ token, newPassword: "Revoke-Reset-9" });
    // Re-read the actual bump value (epoch ms) and derive a fresh, same-second session.
    const user = await usersRepo.findById(userId);
    const freshIatSec = Math.floor((user!.tokensValidAfter ?? 0) / 1000);
    const freshSession = buildSession(userId, email, freshIatSec);

    expect(await isSessionRevoked(oldSession)).toBe(true);
    expect(await isSessionRevoked(freshSession)).toBe(false);
  });

  it("changePassword bumps tokens_valid_after: older session revoked, same-second session not", async () => {
    const email = uniqueEmail();
    const password = "Original-Pass-10";
    const userId = await makeVerifiedUser(email, password);

    const nowSec = Math.floor(Date.now() / 1000);
    const oldSession = buildSession(userId, email, nowSec - 5);

    await changePassword(userId, { currentPassword: password, newPassword: "Revoke-Change-10" });

    const user = await usersRepo.findById(userId);
    const freshIatSec = Math.floor((user!.tokensValidAfter ?? 0) / 1000);
    const freshSession = buildSession(userId, email, freshIatSec);

    expect(await isSessionRevoked(oldSession)).toBe(true);
    expect(await isSessionRevoked(freshSession)).toBe(false);
  });
});
