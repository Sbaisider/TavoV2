/**
 * Integration: oauthLogin (service-level, no provider network).
 * Covers new-user creation + link, idempotent re-login (touch lastUsedAt),
 * provider-unverified / no-email guards, auto-link of verified user,
 * block on unverified existing user, rememberMe propagation, and the
 * 2FA challenge path (method = "oauth_google" carried through verify2fa).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { hash } from "bcryptjs";
import { generate } from "otplib";
import * as authService from "@/services/auth.service";
import { AuthError, AuthErrorCode } from "@/services/auth.service";
import * as usersRepo from "@/repos/users.repo";
import * as oauthAccountsRepo from "@/repos/oauthAccounts.repo";

const TOTP_PERIOD_SEC = 30;
function currentTotpStep(): number {
  return Math.floor(Date.now() / 1000 / TOTP_PERIOD_SEC);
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

/** Crea direttamente un utente NON verificato (emailVerifiedAt = null). */
async function makeUnverifiedUser(email: string, password: string): Promise<string> {
  const id = crypto.randomUUID();
  await usersRepo.createUser({
    id,
    email,
    passwordHash: await hash(password, 10),
    displayName: "Test Unverified",
    createdAt: new Date().toISOString(),
    emailVerifiedAt: null,
    totpEnabled: false,
    failedLoginCount: 0,
  });
  return id;
}

describe("oauthLogin (integration, service-level)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error(
        "Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db → tavo-reservations-integration.db)."
      );
    }
  });

  it("new user: creates users(emailVerifiedAt set) + oauth_accounts link, returns LoginResult", async () => {
    const email = freshEmail();
    const sub = "sub-" + crypto.randomUUID();

    const result = await authService.oauthLogin({
      provider: "google",
      providerAccountId: sub,
      email,
      emailVerified: true,
      name: "X",
    });

    // Non deve essere il branch 2FA: deve essere un LoginResult completo.
    expect("twoFactorRequired" in result && result.twoFactorRequired).toBeFalsy();
    if ("twoFactorRequired" in result && result.twoFactorRequired) return;

    expect(result.user).toBeDefined();
    expect(result.user.email).toBe(email);
    expect(typeof result.sessionToken).toBe("string");
    expect(result.sessionToken.length).toBeGreaterThan(0);
    expect(result.role).toBeTruthy();
    expect(result.redirectTo).toBeTruthy();

    // users row creata e verificata.
    const created = await usersRepo.findByEmail(email);
    expect(created).toBeDefined();
    expect(created!.id).toBe(result.user.id);
    expect(created!.emailVerifiedAt).toBeTruthy();

    // oauth_accounts link creato.
    const link = await oauthAccountsRepo.findByProviderAndSub("google", sub);
    expect(link).toBeDefined();
    expect(link!.userId).toBe(result.user.id);
    expect(link!.email).toBe(email);
  });

  it("idempotent: same provider+sub returns same user (no duplicate link) and bumps lastUsedAt", async () => {
    const email = freshEmail();
    const sub = "sub-" + crypto.randomUUID();
    const input = {
      provider: "google" as const,
      providerAccountId: sub,
      email,
      emailVerified: true,
      name: "X",
    };

    const first = await authService.oauthLogin(input);
    expect("twoFactorRequired" in first && first.twoFactorRequired).toBeFalsy();
    if ("twoFactorRequired" in first && first.twoFactorRequired) return;

    const linkAfterFirst = await oauthAccountsRepo.findByProviderAndSub("google", sub);
    expect(linkAfterFirst).toBeDefined();
    const firstLastUsed = linkAfterFirst!.lastUsedAt;

    // Garantisce un timestamp differente sull'update.
    await new Promise((r) => setTimeout(r, 5));

    const second = await authService.oauthLogin(input);
    expect("twoFactorRequired" in second && second.twoFactorRequired).toBeFalsy();
    if ("twoFactorRequired" in second && second.twoFactorRequired) return;

    // Stesso utente.
    expect(second.user.id).toBe(first.user.id);

    // Nessun link duplicato: una sola riga per (provider, sub).
    const links = (await oauthAccountsRepo.findByUser(first.user.id)).filter(
      (l) => l.provider === "google" && l.providerAccountId === sub
    );
    expect(links.length).toBe(1);

    // lastUsedAt aggiornato (>= precedente).
    const linkAfterSecond = await oauthAccountsRepo.findByProviderAndSub("google", sub);
    expect(linkAfterSecond!.lastUsedAt).toBeGreaterThanOrEqual(firstLastUsed ?? 0);
  });

  it("provider emailVerified:false → OAUTH_PROVIDER_EMAIL_UNVERIFIED", async () => {
    const email = freshEmail();
    let err: unknown;
    try {
      await authService.oauthLogin({
        provider: "google",
        providerAccountId: "sub-" + crypto.randomUUID(),
        email,
        emailVerified: false,
        name: "X",
      });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).code).toBe(AuthErrorCode.OAUTH_PROVIDER_EMAIL_UNVERIFIED);
  });

  it("no email (email:null) → VALIDATION_ERROR", async () => {
    let err: unknown;
    try {
      await authService.oauthLogin({
        provider: "google",
        providerAccountId: "sub-" + crypto.randomUUID(),
        email: null,
        emailVerified: true,
        name: "X",
      });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).code).toBe(AuthErrorCode.VALIDATION_ERROR);
  });

  it("auto-link: existing VERIFIED user with same email → links to that user (same id), oauth_accounts row exists", async () => {
    const email = freshEmail();
    const existingId = await makeVerifiedUser(email, "Password123!");
    const sub = "sub-" + crypto.randomUUID();

    const result = await authService.oauthLogin({
      provider: "google",
      providerAccountId: sub,
      email,
      emailVerified: true,
      name: "Whatever",
    });

    expect("twoFactorRequired" in result && result.twoFactorRequired).toBeFalsy();
    if ("twoFactorRequired" in result && result.twoFactorRequired) return;

    // Stesso utente preesistente (nessun nuovo account creato).
    expect(result.user.id).toBe(existingId);

    const link = await oauthAccountsRepo.findByProviderAndSub("google", sub);
    expect(link).toBeDefined();
    expect(link!.userId).toBe(existingId);
  });

  it("existing UNVERIFIED user same email → OAUTH_LINK_NEEDS_VERIFICATION", async () => {
    const email = freshEmail();
    await makeUnverifiedUser(email, "Password123!");

    let err: unknown;
    try {
      await authService.oauthLogin({
        provider: "google",
        providerAccountId: "sub-" + crypto.randomUUID(),
        email,
        emailVerified: true,
        name: "X",
      });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).code).toBe(AuthErrorCode.OAUTH_LINK_NEEDS_VERIFICATION);
  });

  it("rememberMe: oauthLogin(input,{rememberMe:true}) for non-2FA user → result.rememberMe true", async () => {
    const email = freshEmail();
    const result = await authService.oauthLogin(
      {
        provider: "google",
        providerAccountId: "sub-" + crypto.randomUUID(),
        email,
        emailVerified: true,
        name: "X",
      },
      { rememberMe: true }
    );

    expect("twoFactorRequired" in result && result.twoFactorRequired).toBeFalsy();
    if ("twoFactorRequired" in result && result.twoFactorRequired) return;

    expect(result.rememberMe).toBe(true);
  });

  it("2FA + method: oauthLogin returns challenge; verify2fa with current TOTP → method 'oauth_google'", async () => {
    const email = freshEmail();
    const userId = await makeVerifiedUser(email, "Password123!");
    const sub = "sub-" + crypto.randomUUID();

    // Link the OAuth account first (auto-link of the verified user).
    const linkRes = await authService.oauthLogin({
      provider: "google",
      providerAccountId: sub,
      email,
      emailVerified: true,
      name: "X",
    });
    expect("twoFactorRequired" in linkRes && linkRes.twoFactorRequired).toBeFalsy();

    // Enable 2FA on that user.
    const { secret } = await authService.twoFASetup(userId);
    const enableCode = await generate({ secret });
    await authService.twoFAEnable(userId, enableCode);

    // twoFAEnable sets last_totp_step = current step (anti-replay). To let the next
    // current-step code pass in verify2fa, roll the stored step back by one so the
    // fresh code's timeStep (== current step) is strictly greater than afterTimeStep.
    await usersRepo.setLastTotpStep(userId, currentTotpStep() - 1);

    // OAuth login again → now must demand 2FA, carrying method "oauth_google".
    const challengeRes = await authService.oauthLogin(
      {
        provider: "google",
        providerAccountId: sub,
        email,
        emailVerified: true,
        name: "X",
      },
      { rememberMe: true }
    );
    expect("twoFactorRequired" in challengeRes && challengeRes.twoFactorRequired).toBe(true);
    if (!("twoFactorRequired" in challengeRes) || !challengeRes.twoFactorRequired) {
      throw new Error("expected 2FA challenge");
    }
    const challengeId = challengeRes.challengeId;
    expect(typeof challengeId).toBe("string");

    // Complete 2FA with a current TOTP code.
    const verifyCode = await generate({ secret });
    const verified = await authService.verify2fa({ challengeId, code: verifyCode });

    expect(verified.user.id).toBe(userId);
    expect(typeof verified.sessionToken).toBe("string");
    // Method must come from the OAuth challenge, NOT "password".
    expect(verified.method).toBe("oauth_google");
    expect(verified.method).not.toBe("password");
    // rememberMe propagated through the challenge.
    expect(verified.rememberMe).toBe(true);
  });
});
