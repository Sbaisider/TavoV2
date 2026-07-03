/**
 * Integration: full 2FA lifecycle against the real cloned SQLite.
 *
 * Covers twoFASetup/twoFAEnable/twoFADisable, the login -> 2FA challenge ->
 * verify2fa flow (TOTP + recovery code), challenge single-use, rememberMe
 * propagation, recovery code generation/consumption, and one route-level
 * per-challenge rate-limit assertion on POST /api/auth/2fa/verify.
 *
 * Service behavior was read from src/services/auth.service.ts; assertions match
 * the ACTUAL code paths (e.g. non-6-digit -> VALIDATION_ERROR, "000000" ->
 * TWO_FACTOR_INVALID, reused challenge -> CHALLENGE_EXPIRED).
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { generate } from "otplib";
import { hash } from "bcryptjs";
import { NextRequest } from "next/server";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as usersRepo from "@/repos/users.repo";
import { resetRateLimits } from "@/lib/rate-limit";
import {
  twoFASetup,
  twoFAEnable,
  twoFADisable,
  login,
  verify2fa,
  generateRecoveryCodes,
  countRecoveryCodes,
  AuthError,
  AuthErrorCode,
} from "@/services/auth.service";
import { POST as verify2faRoute } from "@/app/api/auth/2fa/verify/route";

const RECOVERY_CODE_RE = /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;

function guardDb() {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("tavo-reservations-integration")) {
    throw new Error(
      "Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db -> tavo-reservations-integration.db)."
    );
  }
}

/**
 * Create a verified user PLUS a club tenant + membership. The membership matters:
 * login() only reaches the `if (user.totpEnabled)` 2FA branch when the user has at
 * least one tenant membership — a membership-less user takes the customer-only
 * early return and is logged in directly (no challenge). See login() in auth.service.ts.
 */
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

  const t = new Date().toISOString();
  const tenantId = crypto.randomUUID();
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "2FA Test Club",
    slug: `c2fa-${tenantId.replace(/-/g, "").slice(0, 16)}`,
    type: "club",
    status: "active",
    plan: "test",
    createdAt: t,
  });
  await db.insert(schema.memberships).values({
    id: crypto.randomUUID(),
    tenantId,
    userId: id,
    role: "manager",
    scopeType: "ALL",
    scopeLocationIdsJson: null,
    createdAt: t,
    revokedAt: null,
  });

  return id;
}

/**
 * Enable 2FA on a fresh verified+membership user, returning {userId, email, password, secret}.
 *
 * twoFAEnable stamps users.last_totp_step = current step; the anti-replay in verify
 * then rejects any code from a step <= that. To keep the TOTP-verify/disable tests
 * deterministic (no 30s wait), we reset last_totp_step to 0 right after enabling so a
 * fresh current-step code is accepted. (Enable itself still proves a valid code works.)
 */
async function makeUserWith2fa() {
  const email = `u-${crypto.randomUUID()}@test.local`;
  const password = "Sup3rSecret!";
  const userId = await makeVerifiedUser(email, password);
  const setup = await twoFASetup(userId);
  const code = await generate({ secret: setup.secret });
  await twoFAEnable(userId, code);
  await usersRepo.setLastTotpStep(userId, 0);
  return { userId, email, password, secret: setup.secret };
}

describe("auth 2FA — setup/enable/verify/recovery/disable (service + route)", () => {
  beforeAll(() => {
    guardDb();
  });

  describe("twoFASetup", () => {
    it("returns otpauthUrl + base32 secret and leaves totp_enabled false", async () => {
      const email = `u-${crypto.randomUUID()}@test.local`;
      const userId = await makeVerifiedUser(email, "Sup3rSecret!");

      const setup = await twoFASetup(userId);
      expect(typeof setup.secret).toBe("string");
      expect(setup.secret.length).toBeGreaterThan(0);
      expect(setup.otpauthUrl).toContain("otpauth://totp/");
      expect(setup.otpauthUrl).toContain("secret=");

      const user = await usersRepo.findById(userId);
      expect(user?.totpEnabled).toBeFalsy();
      expect(user?.totpSecretEnc).toBeTruthy();
    });
  });

  describe("twoFAEnable", () => {
    it("enables with the current TOTP code (totp_enabled becomes true)", async () => {
      const email = `u-${crypto.randomUUID()}@test.local`;
      const userId = await makeVerifiedUser(email, "Sup3rSecret!");
      const setup = await twoFASetup(userId);

      const code = await generate({ secret: setup.secret });
      await twoFAEnable(userId, code);

      const user = await usersRepo.findById(userId);
      expect(user?.totpEnabled).toBeTruthy();
    });

    it("rejects a bad code with TWO_FACTOR_INVALID", async () => {
      const email = `u-${crypto.randomUUID()}@test.local`;
      const userId = await makeVerifiedUser(email, "Sup3rSecret!");
      await twoFASetup(userId);

      await expect(twoFAEnable(userId, "000000")).rejects.toMatchObject({
        code: AuthErrorCode.TWO_FACTOR_INVALID,
      });
      const user = await usersRepo.findById(userId);
      expect(user?.totpEnabled).toBeFalsy();
    });
  });

  describe("login with 2FA enabled", () => {
    it("returns a challenge (twoFactorRequired) and no sessionToken", async () => {
      const { email, password } = await makeUserWith2fa();

      const result = await login({ email, password });
      expect("twoFactorRequired" in result && result.twoFactorRequired).toBe(true);
      if (!("twoFactorRequired" in result) || !result.twoFactorRequired) {
        throw new Error("expected 2FA challenge");
      }
      expect(typeof result.challengeId).toBe("string");
      expect("sessionToken" in result).toBe(false);
    });
  });

  describe("verify2fa with TOTP", () => {
    it("succeeds (method 'password', rememberMe false), consumes the challenge, and reuse -> CHALLENGE_EXPIRED", async () => {
      const { email, password, secret } = await makeUserWith2fa();

      const challenge = await login({ email, password });
      if (!("twoFactorRequired" in challenge) || !challenge.twoFactorRequired) {
        throw new Error("expected 2FA challenge");
      }
      const challengeId = challenge.challengeId;

      const code = await generate({ secret });
      const ok = await verify2fa({ challengeId, code });
      expect(ok.method).toBe("password");
      expect(ok.rememberMe).toBe(false);
      expect(typeof ok.sessionToken).toBe("string");
      expect(ok.sessionToken.length).toBeGreaterThan(0);
      expect(ok.user.email).toBe(email);

      // Single-use: the same challengeId is now consumed.
      await expect(verify2fa({ challengeId, code })).rejects.toMatchObject({
        code: AuthErrorCode.CHALLENGE_EXPIRED,
      });
    });

    it("rejects an invalid 6-digit code '000000' with TWO_FACTOR_INVALID", async () => {
      const { email, password } = await makeUserWith2fa();
      const challenge = await login({ email, password });
      if (!("twoFactorRequired" in challenge) || !challenge.twoFactorRequired) {
        throw new Error("expected 2FA challenge");
      }

      await expect(
        verify2fa({ challengeId: challenge.challengeId, code: "000000" })
      ).rejects.toMatchObject({ code: AuthErrorCode.TWO_FACTOR_INVALID });
    });

    it("rejects a non-6-digit code with VALIDATION_ERROR", async () => {
      const { email, password } = await makeUserWith2fa();
      const challenge = await login({ email, password });
      if (!("twoFactorRequired" in challenge) || !challenge.twoFactorRequired) {
        throw new Error("expected 2FA challenge");
      }

      // Service path: code present but length !== 6 / not all digits -> VALIDATION_ERROR
      // ("Codice a 6 cifre richiesto"). See verify2fa in auth.service.ts.
      await expect(
        verify2fa({ challengeId: challenge.challengeId, code: "12345" })
      ).rejects.toMatchObject({ code: AuthErrorCode.VALIDATION_ERROR });
    });
  });

  describe("rememberMe propagation through 2FA", () => {
    it("login({rememberMe:true}) -> challenge -> verify2fa returns rememberMe true", async () => {
      const { email, password, secret } = await makeUserWith2fa();

      const challenge = await login({ email, password, rememberMe: true });
      if (!("twoFactorRequired" in challenge) || !challenge.twoFactorRequired) {
        throw new Error("expected 2FA challenge");
      }
      const code = await generate({ secret });
      const ok = await verify2fa({ challengeId: challenge.challengeId, code });
      expect(ok.rememberMe).toBe(true);
      expect(ok.method).toBe("password");
    });
  });

  describe("recovery codes", () => {
    it("generateRecoveryCodes -> 10 well-formed codes; countRecoveryCodes == 10", async () => {
      const { userId } = await makeUserWith2fa();

      const codes = await generateRecoveryCodes(userId);
      expect(codes).toHaveLength(10);
      for (const c of codes) {
        expect(c).toMatch(RECOVERY_CODE_RE);
      }
      expect(await countRecoveryCodes(userId)).toBe(10);
    });

    it("a recovery code completes verify2fa (method 'recovery_code'), reuse -> RECOVERY_CODE_INVALID, count decremented", async () => {
      const { userId, email, password } = await makeUserWith2fa();
      const codes = await generateRecoveryCodes(userId);
      const recoveryCode = codes[0]!;
      expect(await countRecoveryCodes(userId)).toBe(10);

      const challenge = await login({ email, password });
      if (!("twoFactorRequired" in challenge) || !challenge.twoFactorRequired) {
        throw new Error("expected 2FA challenge");
      }
      const ok = await verify2fa({ challengeId: challenge.challengeId, recoveryCode });
      expect(ok.method).toBe("recovery_code");
      expect(await countRecoveryCodes(userId)).toBe(9);

      // Re-using the same recovery code on a fresh challenge fails.
      const challenge2 = await login({ email, password });
      if (!("twoFactorRequired" in challenge2) || !challenge2.twoFactorRequired) {
        throw new Error("expected 2FA challenge");
      }
      await expect(
        verify2fa({ challengeId: challenge2.challengeId, recoveryCode })
      ).rejects.toMatchObject({ code: AuthErrorCode.RECOVERY_CODE_INVALID });
      expect(await countRecoveryCodes(userId)).toBe(9);
    });

    it("generateRecoveryCodes when 2FA is off -> TWO_FA_NOT_ENABLED", async () => {
      const email = `u-${crypto.randomUUID()}@test.local`;
      const userId = await makeVerifiedUser(email, "Sup3rSecret!");

      await expect(generateRecoveryCodes(userId)).rejects.toMatchObject({
        code: AuthErrorCode.TWO_FA_NOT_ENABLED,
      });
      // countRecoveryCodes is 0 when 2FA is off.
      expect(await countRecoveryCodes(userId)).toBe(0);
    });
  });

  describe("twoFADisable", () => {
    it("disables 2FA with a valid code AND purges recovery codes", async () => {
      const { userId, secret } = await makeUserWith2fa();
      await generateRecoveryCodes(userId);
      expect(await countRecoveryCodes(userId)).toBe(10);

      const code = await generate({ secret });
      await twoFADisable(userId, code);

      const user = await usersRepo.findById(userId);
      expect(user?.totpEnabled).toBeFalsy();
      // Recovery codes purged (countRecoveryCodes also returns 0 once 2FA is off).
      expect(await countRecoveryCodes(userId)).toBe(0);
    });

    it("rejects a bad code with TWO_FACTOR_INVALID and leaves 2FA enabled", async () => {
      const { userId } = await makeUserWith2fa();

      await expect(twoFADisable(userId, "000000")).rejects.toMatchObject({
        code: AuthErrorCode.TWO_FACTOR_INVALID,
      });
      const user = await usersRepo.findById(userId);
      expect(user?.totpEnabled).toBeTruthy();
    });
  });

  describe("route POST /api/auth/2fa/verify — per-challenge rate limit", () => {
    beforeEach(() => {
      resetRateLimits();
    });

    it("returns 429 once the per-challenge attempt limit (5) is exceeded", async () => {
      // Per-challenge limit is 5 (RATE_LIMITS.twoFaVerifyPerChallenge); the per-IP
      // limit is 10, so the 6th request to one challengeId trips the per-challenge
      // 429 before the IP limit. We use a syntactically valid (uuid) challengeId
      // and a bad code so the service rejects each pre-limit attempt with 400.
      const challengeId = crypto.randomUUID();

      const makeReq = () =>
        new NextRequest("http://localhost/api/auth/2fa/verify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "203.0.113.7",
          },
          body: JSON.stringify({ challengeId, code: "000000" }),
        });

      // First 5 attempts are allowed by the rate limiter (service rejects them 400).
      for (let i = 0; i < 5; i++) {
        const res = await verify2faRoute(makeReq());
        expect(res.status).not.toBe(429);
      }
      // 6th attempt: per-challenge limit exceeded -> 429.
      const limited = await verify2faRoute(makeReq());
      expect(limited.status).toBe(429);
      expect(limited.headers.get("Retry-After")).toBeTruthy();
    });
  });
});
