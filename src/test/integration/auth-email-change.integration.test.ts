/**
 * Integration: email change flow (auth.service).
 * Covers requestEmailChange (happy / same-as-current / taken soft-fail),
 * confirmEmailChange (happy / reuse / expired) and the orphan-fix race where
 * the target email gets taken between request and confirm.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { hash } from "bcryptjs";

// Capture the verifyUrl token that requestEmailChange emails to the NEW address.
const mailbox = vi.hoisted(() => ({ calls: [] as Array<{ to: string; verifyUrl: string }> }));
vi.mock("@/lib/mailer", () => ({
  sendVerificationEmail: async (a: { to: string; verifyUrl: string }) => {
    mailbox.calls.push(a);
    return { sent: true };
  },
  sendPasswordResetEmail: async (a: { to: string; verifyUrl: string }) => {
    mailbox.calls.push(a);
    return { sent: true };
  },
  sendEmailChangeVerificationEmail: async (a: { to: string; verifyUrl: string }) => {
    mailbox.calls.push(a);
    return { sent: true };
  },
}));

import { db } from "@/db";
import { emailChangeRequests } from "@/db/schema";
import * as usersRepo from "@/repos/users.repo";
import * as emailChangeRequestsRepo from "@/repos/emailChangeRequests.repo";
import { hashToken } from "@/lib/tokens";
import { generateSecureToken } from "@/lib/crypto";
import {
  requestEmailChange,
  confirmEmailChange,
  AuthError,
  AuthErrorCode,
} from "@/services/auth.service";

function tokenFromLastMail(): string {
  const last = mailbox.calls.at(-1);
  if (!last) throw new Error("no mail captured");
  const u = new URL(last.verifyUrl);
  const token = u.searchParams.get("token");
  if (!token) throw new Error("no token in verifyUrl");
  return token;
}

function freshEmail(): string {
  return `u-${crypto.randomUUID()}@test.local`;
}

async function makeVerifiedUser(email: string, password: string): Promise<string> {
  const id = crypto.randomUUID();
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

describe("auth.service — email change", () => {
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

  it("requestEmailChange happy path: creates row + emails verifyUrl token to new address", async () => {
    const userA = await makeVerifiedUser(freshEmail(), "password123");
    const newEmail = freshEmail();

    const res = await requestEmailChange(userA, { newEmail });
    expect(res).toBeUndefined();

    // mailer called against the NEW email with a usable token
    expect(mailbox.calls.length).toBe(1);
    expect(mailbox.calls[0]!.to).toBe(newEmail);
    const token = tokenFromLastMail();
    expect(token.length).toBeGreaterThan(0);

    // a request row exists, unused, with matching token hash
    const row = await emailChangeRequestsRepo.findByTokenHash(hashToken(token));
    expect(row).toBeDefined();
    expect(row!.userId).toBe(userA);
    expect(row!.newEmail).toBe(newEmail);
    expect(row!.usedAt).toBeNull();
  });

  it("requestEmailChange same-as-current email -> VALIDATION_ERROR", async () => {
    const email = freshEmail();
    const userA = await makeVerifiedUser(email, "password123");

    await expect(requestEmailChange(userA, { newEmail: email })).rejects.toMatchObject({
      code: AuthErrorCode.VALIDATION_ERROR,
    });
    // no mail on validation failure
    expect(mailbox.calls.length).toBe(0);
  });

  it("requestEmailChange to an email taken by another user -> void, NO mail, NO usable token", async () => {
    const takenEmail = freshEmail();
    await makeVerifiedUser(takenEmail, "password123"); // userB owns takenEmail
    const userA = await makeVerifiedUser(freshEmail(), "password123");

    const res = await requestEmailChange(userA, { newEmail: takenEmail });
    expect(res).toBeUndefined();
    // soft-fail: silently OK, but no email sent
    expect(mailbox.calls.length).toBe(0);
  });

  it("confirmEmailChange happy: returns {userId,newEmail}, updates users.email, marks request used; reuse -> EMAIL_CHANGE_TOKEN_INVALID", async () => {
    const userA = await makeVerifiedUser(freshEmail(), "password123");
    const newEmail = freshEmail();

    await requestEmailChange(userA, { newEmail });
    const token = tokenFromLastMail();

    const result = await confirmEmailChange(token);
    expect(result).toEqual({ userId: userA, newEmail });

    // users.email updated
    const updated = await usersRepo.findById(userA);
    expect(updated!.email).toBe(newEmail);

    // request marked used
    const row = await emailChangeRequestsRepo.findByTokenHash(hashToken(token));
    expect(row!.usedAt).not.toBeNull();

    // reuse of the same (now consumed) token -> invalid
    await expect(confirmEmailChange(token)).rejects.toMatchObject({
      code: AuthErrorCode.EMAIL_CHANGE_TOKEN_INVALID,
    });
  });

  it("confirmEmailChange expired token -> EMAIL_CHANGE_TOKEN_INVALID", async () => {
    const userA = await makeVerifiedUser(freshEmail(), "password123");
    const newEmail = freshEmail();

    // Insert an already-expired request directly (request path always uses +1h).
    const token = generateSecureToken(32);
    await emailChangeRequestsRepo.createRequest({
      id: crypto.randomUUID(),
      userId: userA,
      newEmail,
      tokenHash: hashToken(token),
      expiresAt: Date.now() - 1000,
      usedAt: null,
      createdAt: Date.now() - 2000,
    });

    await expect(confirmEmailChange(token)).rejects.toMatchObject({
      code: AuthErrorCode.EMAIL_CHANGE_TOKEN_INVALID,
    });
  });

  it("orphan-fix race: target email taken after request -> EMAIL_CHANGE_EMAIL_TAKEN AND request marked used", async () => {
    const userA = await makeVerifiedUser(freshEmail(), "password123");
    const targetEmail = freshEmail();

    // userA requests change to targetEmail (still free) -> capture token
    await requestEmailChange(userA, { newEmail: targetEmail });
    const token = tokenFromLastMail();
    const reqRow = await emailChangeRequestsRepo.findByTokenHash(hashToken(token));
    expect(reqRow).toBeDefined();
    const requestId = reqRow!.id;

    // Race: another user now grabs targetEmail before confirmation
    await usersRepo.createUser({
      id: crypto.randomUUID(),
      email: targetEmail,
      passwordHash: await hash("password123", 10),
      displayName: "Racer",
      createdAt: new Date().toISOString(),
      emailVerifiedAt: Date.now(),
      totpEnabled: false,
      failedLoginCount: 0,
    });

    // confirm throws TAKEN (single call: the throw also consumes the request)
    let caught: unknown;
    try {
      await confirmEmailChange(token);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(AuthError);
    expect((caught as AuthError).code).toBe(AuthErrorCode.EMAIL_CHANGE_EMAIL_TAKEN);

    // ORPHAN-FIX: the request row is now marked used (no orphan PENDING row)
    const [after] = await db
      .select()
      .from(emailChangeRequests)
      .where(eq(emailChangeRequests.id, requestId));
    expect(after).toBeDefined();
    expect(after!.usedAt).not.toBeNull();

    // userA's email is unchanged (still not targetEmail)
    const ua = await usersRepo.findById(userA);
    expect(ua!.email).not.toBe(targetEmail);
  });
});
