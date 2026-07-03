/**
 * Auth service integration: register (double opt-in) → verifyEmail → login → me,
 * plus lockout, anti-enumeration and one route-level rate-limit check.
 *
 * The mailer is mocked so we can capture the plaintext verify token from the URL
 * that register() emails (the DB only stores the sha256 hash).
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { eq } from "drizzle-orm";

// Capture emails: the factory pushes every call into `mailbox.calls`.
const mailbox = vi.hoisted(() => ({ calls: [] as Array<{ to: string; verifyUrl?: string; resetUrl?: string }> }));
vi.mock("@/lib/mailer", () => ({
  sendVerificationEmail: async (a: { to: string; verifyUrl: string }) => {
    mailbox.calls.push(a);
    return { sent: true };
  },
  sendPasswordResetEmail: async (a: { to: string; resetUrl: string }) => {
    mailbox.calls.push(a);
    return { sent: true };
  },
  sendEmailChangeVerificationEmail: async (a: { to: string; verifyUrl: string }) => {
    mailbox.calls.push(a);
    return { sent: true };
  },
}));

import { db } from "@/db";
import { users, pendingUsers, emailVerificationTokens, tenants, memberships } from "@/db/schema";
import * as authService from "@/services/auth.service";
import { AuthError } from "@/services/auth.service";
import * as usersRepo from "@/repos/users.repo";
import { hashToken } from "@/lib/tokens";
import { resetRateLimits } from "@/lib/rate-limit";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("tavo-reservations-integration")) {
  throw new Error(
    "Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db → tavo-reservations-integration.db)."
  );
}

function uniqueEmail(): string {
  return `u-${crypto.randomUUID()}@test.local`;
}

/** Pull the plaintext verify token from the last emailed verifyUrl. */
function lastVerifyToken(): string {
  const call = mailbox.calls.at(-1);
  expect(call).toBeDefined();
  expect(call!.verifyUrl).toBeDefined();
  const token = new URL(call!.verifyUrl!).searchParams.get("token");
  expect(token).toBeTruthy();
  return token!;
}

/** Register + verify, returning the new userId and credentials (login-ready). */
async function registerAndVerify(email: string, password: string): Promise<string> {
  mailbox.calls.splice(0);
  const reg = await authService.register({
    displayName: "Test User",
    email,
    password,
    acceptTerms: true,
  });
  expect(reg.status).toBe("PENDING_EMAIL_VERIFICATION");
  const token = lastVerifyToken();
  const res = await authService.verifyEmail(token);
  expect(res.status).toBe("VERIFIED");
  if (res.status !== "VERIFIED") throw new Error("expected VERIFIED");
  return res.userId;
}

describe("auth: register / verifyEmail / login / me", () => {
  beforeAll(() => {
    const u = process.env.DATABASE_URL ?? "";
    if (!u.includes("tavo-reservations-integration")) {
      throw new Error("Wrong DATABASE_URL for integration test");
    }
  });

  beforeEach(() => {
    mailbox.calls.splice(0);
    resetRateLimits();
  });

  // ---------------------------------------------------------------- register

  it("register happy path: creates pending_users row + verification token, returns PENDING", async () => {
    const email = uniqueEmail();
    const result = await authService.register({
      displayName: "Mario Rossi",
      email,
      password: "supersecret1",
      acceptTerms: true,
    });
    expect(result).toEqual({ status: "PENDING_EMAIL_VERIFICATION" });

    const pending = await db.query.pendingUsers.findFirst({ where: eq(pendingUsers.email, email) });
    expect(pending).toBeDefined();
    expect(pending!.displayName).toBe("Mario Rossi");

    // Exactly one token row for that pending user, matching the emailed plaintext hash.
    const token = lastVerifyToken();
    const tokenRow = await db.query.emailVerificationTokens.findFirst({
      where: eq(emailVerificationTokens.tokenHash, hashToken(token)),
    });
    expect(tokenRow).toBeDefined();
    expect(tokenRow!.pendingUserId).toBe(pending!.id);
    expect(tokenRow!.usedAt).toBeNull();

    // No users row yet (double opt-in: user is created only on verifyEmail).
    const userRow = await db.query.users.findFirst({ where: eq(users.email, email) });
    expect(userRow).toBeUndefined();
  });

  it("register duplicate email (existing verified user) -> EMAIL_EXISTS", async () => {
    const email = uniqueEmail();
    await registerAndVerify(email, "supersecret1");

    await expect(
      authService.register({ displayName: "Dup", email, password: "anotherpass1", acceptTerms: true })
    ).rejects.toMatchObject({ code: authService.AuthErrorCode.EMAIL_EXISTS });
  });

  it("register validation: bad email / short password / acceptTerms false -> VALIDATION_ERROR", async () => {
    await expect(
      authService.register({ displayName: "X", email: "not-an-email", password: "supersecret1", acceptTerms: true })
    ).rejects.toMatchObject({ code: authService.AuthErrorCode.VALIDATION_ERROR });

    await expect(
      authService.register({ displayName: "X", email: uniqueEmail(), password: "short", acceptTerms: true })
    ).rejects.toMatchObject({ code: authService.AuthErrorCode.VALIDATION_ERROR });

    await expect(
      // acceptTerms false must be rejected by the schema refine.
      authService.register({ displayName: "X", email: uniqueEmail(), password: "supersecret1", acceptTerms: false })
    ).rejects.toMatchObject({ code: authService.AuthErrorCode.VALIDATION_ERROR });
  });

  // ------------------------------------------------------------- verifyEmail

  it("verifyEmail happy: creates user + personal tenant (slug u-<id>) + customer membership", async () => {
    const email = uniqueEmail();
    mailbox.calls.splice(0);
    await authService.register({ displayName: "Verify Me", email, password: "supersecret1", acceptTerms: true });
    const token = lastVerifyToken();

    const res = await authService.verifyEmail(token);
    expect(res.status).toBe("VERIFIED");
    if (res.status !== "VERIFIED") throw new Error("expected VERIFIED");
    const userId = res.userId;

    const userRow = await db.query.users.findFirst({ where: eq(users.id, userId) });
    expect(userRow).toBeDefined();
    expect(userRow!.email).toBe(email);
    expect(userRow!.emailVerifiedAt).toBeTruthy();

    // Personal tenant slug = "u-" + userId
    const tenantRow = await db.query.tenants.findFirst({ where: eq(tenants.slug, `u-${userId}`) });
    expect(tenantRow).toBeDefined();
    expect(tenantRow!.type).toBe("personal");

    const membershipRow = await db.query.memberships.findFirst({ where: eq(memberships.userId, userId) });
    expect(membershipRow).toBeDefined();
    expect(membershipRow!.role).toBe("customer");
    expect(membershipRow!.tenantId).toBe(tenantRow!.id);

    // pending_user + token rows cleaned up.
    const pendingAfter = await db.query.pendingUsers.findFirst({ where: eq(pendingUsers.email, email) });
    expect(pendingAfter).toBeUndefined();
    const tokenAfter = await db.query.emailVerificationTokens.findFirst({
      where: eq(emailVerificationTokens.tokenHash, hashToken(token)),
    });
    expect(tokenAfter).toBeUndefined();
  });

  it("verifyEmail invalid token -> INVALID", async () => {
    const res = await authService.verifyEmail("totally-bogus-token-value-1234567890");
    expect(res.status).toBe("INVALID");
  });

  it("verifyEmail expired token -> EXPIRED", async () => {
    const email = uniqueEmail();
    mailbox.calls.splice(0);
    await authService.register({ displayName: "Exp", email, password: "supersecret1", acceptTerms: true });
    const token = lastVerifyToken();

    // Force the token's expiry into the past.
    await db
      .update(emailVerificationTokens)
      .set({ expiresAt: Date.now() - 1000 })
      .where(eq(emailVerificationTokens.tokenHash, hashToken(token)));

    const res = await authService.verifyEmail(token);
    expect(res.status).toBe("EXPIRED");

    // No user materialized for an expired token.
    const userRow = await db.query.users.findFirst({ where: eq(users.email, email) });
    expect(userRow).toBeUndefined();
  });

  it("verifyEmail reused token: 2nd call rejected, exactly one users row (no duplicate)", async () => {
    const email = uniqueEmail();
    mailbox.calls.splice(0);
    await authService.register({ displayName: "Reuse", email, password: "supersecret1", acceptTerms: true });
    const token = lastVerifyToken();

    const first = await authService.verifyEmail(token);
    expect(first.status).toBe("VERIFIED");

    // ACTUAL behavior: a successful verify deletes ALL token rows for the pending
    // user (DELETE ... WHERE pending_user_id = ?) before deleting the pending row.
    // So a second call finds no token row → INVALID (not ALREADY_VERIFIED, which
    // would require a surviving used_at-set token row). Either way it is rejected
    // and must NOT create a second user.
    const second = await authService.verifyEmail(token);
    expect(second.status).toBe("INVALID");
    expect(second.status).not.toBe("VERIFIED");

    const rows = await db.select().from(users).where(eq(users.email, email));
    expect(rows.length).toBe(1);
  });

  // -------------------------------------------------------------------- login

  it("login success after register+verify: sessionToken + redirectTo /app, rememberMe false, resets lockout + sets lastLoginAt", async () => {
    const email = uniqueEmail();
    const password = "supersecret1";
    const userId = await registerAndVerify(email, password);

    const result = await authService.login({ email, password });
    expect("twoFactorRequired" in result && result.twoFactorRequired).toBeFalsy();
    if ("twoFactorRequired" in result && result.twoFactorRequired) throw new Error("unexpected 2FA");

    expect(result.user.id).toBe(userId);
    expect(result.user.email).toBe(email);
    expect(typeof result.sessionToken).toBe("string");
    expect(result.sessionToken.length).toBeGreaterThan(0);
    expect(result.redirectTo).toBe("/app");
    expect(result.role).toBe("customer");
    expect(result.rememberMe).toBe(false);
    expect(result.tenant.slug).toBe(`u-${userId}`);

    const userRow = await db.query.users.findFirst({ where: eq(users.id, userId) });
    expect(userRow!.failedLoginCount).toBe(0);
    expect(userRow!.lastLoginAt).toBeTruthy();
  });

  it("login wrong password -> INVALID_CREDENTIALS and increments failedLoginCount", async () => {
    const email = uniqueEmail();
    const userId = await registerAndVerify(email, "supersecret1");

    await expect(authService.login({ email, password: "wrong-password" })).rejects.toMatchObject({
      code: authService.AuthErrorCode.INVALID_CREDENTIALS,
    });

    const userRow = await db.query.users.findFirst({ where: eq(users.id, userId) });
    expect(userRow!.failedLoginCount).toBe(1);
  });

  it("login: 5 wrong attempts then 6th -> AUTH_LOCKED", async () => {
    const email = uniqueEmail();
    await registerAndVerify(email, "supersecret1");

    // 5 wrong attempts: each throws INVALID_CREDENTIALS, the 5th sets locked_until.
    for (let i = 0; i < 5; i++) {
      await expect(authService.login({ email, password: "nope-wrong" })).rejects.toMatchObject({
        code: authService.AuthErrorCode.INVALID_CREDENTIALS,
      });
    }
    // 6th attempt: now locked even though we try the right password.
    await expect(
      authService.login({ email, password: "supersecret1", rememberMe: false })
    ).rejects.toMatchObject({
      code: authService.AuthErrorCode.AUTH_LOCKED,
    });
  });

  it("login non-existent email -> INVALID_CREDENTIALS", async () => {
    await expect(
      authService.login({ email: uniqueEmail(), password: "whatever1", rememberMe: false })
    ).rejects.toMatchObject({ code: authService.AuthErrorCode.INVALID_CREDENTIALS });
  });

  it("login disabled (soft-deleted) user -> INVALID_CREDENTIALS", async () => {
    const email = uniqueEmail();
    const password = "supersecret1";
    const userId = await registerAndVerify(email, password);

    await usersRepo.softDelete(userId, new Date().toISOString());

    await expect(authService.login({ email, password, rememberMe: false })).rejects.toMatchObject({
      code: authService.AuthErrorCode.INVALID_CREDENTIALS,
    });
  });

  // ----------------------------------------------------------------------- me

  it("me(session) returns emailVerified + totpEnabled flags", async () => {
    const email = uniqueEmail();
    const userId = await registerAndVerify(email, "supersecret1");

    const personalTenant = await db.query.tenants.findFirst({ where: eq(tenants.slug, `u-${userId}`) });
    expect(personalTenant).toBeDefined();

    const result = await authService.me({ uid: userId, role: "customer", tenantId: personalTenant!.id });
    expect(result.user.id).toBe(userId);
    expect(result.emailVerified).toBe(true);
    expect(result.totpEnabled).toBe(false);
    expect(result.role).toBe("customer");
  });
});

// ----------------------------------------------------------- route-level RL

describe("auth route: login rate limit per IP", () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it("POST /api/auth/login 11+ times from same IP -> eventually 429", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const { NextRequest } = await import("next/server");
    const ip = "203.0.113.77";

    let got429 = false;
    // loginPerIp limit is 10/min: vary the email so the tighter per-IP+email
    // bucket (5/min) does not trip first — we want the per-IP cap to fire.
    for (let i = 0; i < 12; i++) {
      const req = new NextRequest("http://localhost/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({ email: `rl-${i}@test.local`, password: "whatever1" }),
      });
      const res = await POST(req);
      if (res.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });
});
