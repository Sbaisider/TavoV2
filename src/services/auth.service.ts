import "server-only";
/**
 * Auth service — validation, business rules, structured errors.
 * Double opt-in: register creates pending_signup only; verifyEmail creates user+tenant+membership.
 * Login requires emailVerifiedAt (403 EMAIL_NOT_VERIFIED otherwise).
 */
import { hash, compare } from "bcryptjs";
import { randomUUID } from "crypto";
import { z } from "zod";
import { generateSecret, generateURI, verify } from "otplib";
import * as usersRepo from "@/repos/users.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as authChallengesRepo from "@/repos/authChallenges.repo";
import * as platformAdminsRepo from "@/repos/platformAdmins.repo";
import * as pendingUsersRepo from "@/repos/pendingUsers.repo";
import * as emailVerificationTokensRepo from "@/repos/emailVerificationTokens.repo";
import * as oauthAccountsRepo from "@/repos/oauthAccounts.repo";
import * as passwordResetTokensRepo from "@/repos/passwordResetTokens.repo";
import * as emailChangeRequestsRepo from "@/repos/emailChangeRequests.repo";
import * as recoveryCodesRepo from "@/repos/recoveryCodes.repo";
import * as loginHistoryRepo from "@/repos/loginHistory.repo";
import { recordAuthEvent } from "@/repos/auditLog.repo";
import { createSessionToken } from "@/lib/auth";
import { generateSecureToken, encryptPlaintext, decryptCiphertext } from "@/lib/crypto";
import { hashToken } from "@/lib/tokens";
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendEmailChangeVerificationEmail,
} from "@/lib/mailer";
import type { OAuthProvider } from "@/lib/oauth/providers";
import { sqliteDb } from "@/db";

const SALT_ROUNDS = 10;

/**
 * Placeholder password hash usato per gli utenti registrati solo via OAuth.
 * Inizia con il prefisso non-bcrypt "oauth-only:" cosi' bcrypt.compare ritorna
 * sempre false → impossibile fare login con email/password su questi account
 * finche' l'utente non setta una password con /password/reset.
 */
const OAUTH_ONLY_PASSWORD_HASH = "oauth-only:noop";

/** Periodo TOTP standard (secondi). Allineato al default otplib. */
const TOTP_PERIOD_SEC = 30;

/** Timestep TOTP corrente (epoch/period), per anti-replay (users.last_totp_step). */
function currentTotpStep(): number {
  return Math.floor(Date.now() / 1000 / TOTP_PERIOD_SEC);
}

export const AuthErrorCode = {
  EMAIL_EXISTS: "EMAIL_EXISTS",
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  AUTH_LOCKED: "AUTH_LOCKED",
  TENANT_SLUG_EXISTS: "TENANT_SLUG_EXISTS",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  TWO_FACTOR_INVALID: "TWO_FACTOR_INVALID",
  CHALLENGE_EXPIRED: "CHALLENGE_EXPIRED",
  EMAIL_ALREADY_VERIFIED: "EMAIL_ALREADY_VERIFIED",
  VERIFY_EMAIL_INVALID: "VERIFY_EMAIL_INVALID",
  SIGNUP_TOKEN_INVALID: "SIGNUP_TOKEN_INVALID",
  SIGNUP_TOKEN_EXPIRED: "SIGNUP_TOKEN_EXPIRED",
  EMAIL_NOT_VERIFIED: "EMAIL_NOT_VERIFIED",
  OAUTH_LINK_NEEDS_VERIFICATION: "OAUTH_LINK_NEEDS_VERIFICATION",
  OAUTH_PROVIDER_EMAIL_UNVERIFIED: "OAUTH_PROVIDER_EMAIL_UNVERIFIED",
  PASSWORD_RESET_TOKEN_INVALID: "PASSWORD_RESET_TOKEN_INVALID",
  EMAIL_CHANGE_TOKEN_INVALID: "EMAIL_CHANGE_TOKEN_INVALID",
  EMAIL_CHANGE_EMAIL_TAKEN: "EMAIL_CHANGE_EMAIL_TAKEN",
  RECOVERY_CODE_INVALID: "RECOVERY_CODE_INVALID",
  TWO_FA_NOT_ENABLED: "TWO_FA_NOT_ENABLED",
} as const;

export type AuthErrorCode = (typeof AuthErrorCode)[keyof typeof AuthErrorCode];

export class AuthError extends Error {
  constructor(
    public code: AuthErrorCode,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "AuthError";
  }
}

const registerSchema = z.object({
  displayName: z.string().min(1, "Nome richiesto").transform((s) => s.trim()),
  email: z.string().email("Email non valida").transform((s) => s.trim().toLowerCase()),
  password: z.string().min(8, "Password almeno 8 caratteri"),
  /** Termini & Privacy: obbligatorio. Validato a true per accettare la registrazione. */
  acceptTerms: z.boolean().refine((v) => v === true, "Devi accettare Termini e Privacy"),
  /** Marketing opt-in: facoltativo, default false. */
  acceptMarketing: z.boolean().optional().default(false),
});

const loginSchema = z.object({
  email: z.string().email("Email non valida").transform((s) => s.trim().toLowerCase()),
  password: z.string().min(1, "Password richiesta"),
  rememberMe: z.boolean().optional().default(false),
});

export type RegisterResult = {
  status: "PENDING_EMAIL_VERIFICATION";
};

export async function register(input: z.input<typeof registerSchema>): Promise<RegisterResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.flatten().fieldErrors;
    const msg = Object.values(first).flat().join(" ") || "Dati non validi";
    throw new AuthError(AuthErrorCode.VALIDATION_ERROR, msg, parsed.error.flatten());
  }
  const { displayName, email, password, acceptMarketing } = parsed.data;

  const existingUser = await usersRepo.findByEmail(email);
  if (existingUser) throw new AuthError(AuthErrorCode.EMAIL_EXISTS, "Email già registrata");

  const now = new Date();
  const nowMs = now.getTime();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const passwordHash = await hash(password, SALT_ROUNDS);
  const verifyToken = generateSecureToken(32);
  const verifyTokenHash = hashToken(verifyToken);

  const pendingId = await pendingUsersRepo.upsertPendingUserByEmail(email, {
    passwordHash,
    displayName,
    createdAt: nowMs,
    marketingOptIn: acceptMarketing,
  });

  await emailVerificationTokensRepo.createToken({
    id: randomUUID(),
    pendingUserId: pendingId,
    tokenHash: verifyTokenHash,
    expiresAt: expiresAt.getTime(),
    createdAt: nowMs,
    usedAt: null,
  });

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.VERIFY_EMAIL_BASE_URL || "http://localhost:3000";
  const verifyUrl = `${baseUrl}/api/auth/email/verify?token=${encodeURIComponent(verifyToken)}`;
  try {
    await sendVerificationEmail({ to: email, verifyUrl, displayName });
  } catch (err) {
    // Best-effort email sending: do not fail registration on SMTP issues.
    if (process.env.NODE_ENV !== "production") {
      console.error("[auth] sendVerificationEmail failed; verifyUrl:", verifyUrl, "error:", err);
    } else {
      console.error("[auth] sendVerificationEmail failed:", err);
    }
  }

  return { status: "PENDING_EMAIL_VERIFICATION" };
}

export type LoginResult =
  | {
      user: { id: string; email: string; displayName: string };
      tenant: { id: string; name: string; slug: string; type?: string };
      role: string;
      sessionToken: string;
      redirectTo: string;
      twoFactorRequired?: false;
      /** True se l'utente ha selezionato "Ricordami" → cookie 30gg invece di 7gg. */
      rememberMe?: boolean;
    }
  | {
      twoFactorRequired: true;
      challengeId: string;
    };

/**
 * Destinazione post-login del platform admin: chi ha anche membership di tenant
 * atterra sull'hub /app (dove vede i propri locali e il link alla console),
 * chi è solo admin di piattaforma va dritto a /app/admin.
 */
async function adminRedirectTarget(userId: string): Promise<string> {
  const memberships = await userTenantsRepo.findAllByUserId(userId);
  return memberships.length > 0 ? "/app" : "/app/admin";
}

export async function login(input: z.input<typeof loginSchema>): Promise<LoginResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.flatten().fieldErrors;
    const msg = Object.values(first).flat().join(" ") || "Dati non validi";
    throw new AuthError(AuthErrorCode.VALIDATION_ERROR, msg, parsed.error.flatten());
  }
  const { email, password, rememberMe } = parsed.data;

  const user = await usersRepo.findByEmail(email);
  if (!user) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Email o password non validi");
  if (user.disabledAt) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Account disabilitato");

  const now = Date.now();
  const lockedUntil = user.lockedUntil ?? 0;
  if (lockedUntil > now) {
    throw new AuthError(
      AuthErrorCode.AUTH_LOCKED,
      "Account temporaneamente bloccato. Riprova tra qualche minuto."
    );
  }

  const valid = await compare(password, user.passwordHash);
  if (!valid) {
    await usersRepo.incrementFailedLogin(user.id);
    throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Email o password non validi");
  }

  // 2FA PRIMA di qualunque emissione di sessione: vale anche per il platform admin
  // (TS-0.1: il ramo admin non deve bypassare il TOTP) e per gli utenti senza
  // membership. La sessione viene emessa solo da verify2fa, che riconosce il
  // platform admin ed emette la claim `pa`.
  if (user.totpEnabled) {
    const challengeId = randomUUID();
    const expiresAt = now + 5 * 60 * 1000;
    await authChallengesRepo.createChallenge({
      id: challengeId,
      userId: user.id,
      type: "2fa",
      expiresAt,
      consumedAt: null,
      createdAt: now,
      // rememberMe + method propagati allo step 2FA: il cookie viene emesso solo
      // dopo verify2fa, che li rilegge dal challenge (durata cookie + login_history).
      rememberMe,
      method: "password",
    });
    return { twoFactorRequired: true as const, challengeId };
  }

  const isAdmin = await platformAdminsRepo.isPlatformAdmin(user.id);
  if (isAdmin) {
    await usersRepo.resetFailedLoginAndSetLastLogin(user.id);
    const sessionToken = await createSessionToken(
      {
        uid: user.id,
        email: user.email,
        name: user.displayName,
        tenantId: "system",
        role: "admin",
        pa: true,
      },
      { rememberMe }
    );
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      tenant: { id: "system", name: "Admin", slug: "admin", type: "club" },
      role: "admin",
      sessionToken,
      redirectTo: await adminRedirectTarget(user.id),
      rememberMe,
    };
  }

  const membershipsList = await userTenantsRepo.findAllByUserId(user.id);
  const tenantsWithMembership: { tenant: Awaited<ReturnType<typeof tenantsRepo.findById>>; role: string }[] = [];
  for (const m of membershipsList) {
    const tenant = await tenantsRepo.findById(m.tenantId);
    if (tenant) tenantsWithMembership.push({ tenant, role: m.role });
  }
  tenantsWithMembership.sort((a, b) => (a.tenant?.type === "club" ? -1 : b.tenant?.type === "club" ? 1 : 0));
  const chosen = tenantsWithMembership[0];

  if (membershipsList.length === 0) {
    await usersRepo.resetFailedLoginAndSetLastLogin(user.id);
    const sessionToken = await createSessionToken(
      {
        uid: user.id,
        email: user.email,
        name: user.displayName,
        tenantId: "system",
        role: "customer",
      },
      { rememberMe }
    );
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      tenant: { id: "system", name: "Customer", slug: "customer", type: "personal" },
      role: "customer",
      sessionToken,
      redirectTo: "/app",
      rememberMe,
    };
  }

  if (!chosen) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Tenant non trovato");

  if (!chosen.tenant) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Tenant non trovato");
  const tenant = chosen.tenant;

  await usersRepo.resetFailedLoginAndSetLastLogin(user.id);

  const sessionToken = await createSessionToken(
    {
      uid: user.id,
      email: user.email,
      name: user.displayName,
      tenantId: tenant.id,
      role: chosen.role,
    },
    { rememberMe }
  );

  return {
    user: { id: user.id, email: user.email, displayName: user.displayName },
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      type: tenant.type,
    },
    role: chosen.role,
    sessionToken,
    redirectTo: "/app",
    rememberMe,
  };
}

export type Verify2FAResult = {
  user: { id: string; email: string; displayName: string };
  tenant: { id: string; name: string; slug: string; type?: string };
  role: string;
  sessionToken: string;
  redirectTo: string;
  /**
   * Metodo da registrare in login_history: il metodo iniziale del challenge
   * ('password' | 'oauth_*'), oppure 'recovery_code' se è stato usato un codice di backup.
   */
  method: LoginMethod;
  /** "Ricordami" propagato dal login originale: la route sceglie la durata cookie. */
  rememberMe: boolean;
};

const verify2faSchema = z
  .object({
    challengeId: z.string().uuid(),
    code: z.string().optional(),
    recoveryCode: z.string().optional(),
  })
  .refine((d) => Boolean(d.code || d.recoveryCode), {
    message: "Inserisci un codice 2FA o un codice di backup",
    path: ["code"],
  });

export async function verify2fa(input: z.infer<typeof verify2faSchema>): Promise<Verify2FAResult> {
  const parsed = verify2faSchema.safeParse(input);
  if (!parsed.success) {
    const msg = parsed.error.flatten().fieldErrors.code?.join(" ") || "Codice non valido";
    throw new AuthError(AuthErrorCode.VALIDATION_ERROR, msg);
  }
  const { challengeId, code, recoveryCode } = parsed.data;

  const challenge = await authChallengesRepo.findById(challengeId);
  if (!challenge || challenge.type !== "2fa") {
    throw new AuthError(AuthErrorCode.CHALLENGE_EXPIRED, "Sessione scaduta. Riprova ad accedere.");
  }
  if (challenge.consumedAt) {
    throw new AuthError(AuthErrorCode.CHALLENGE_EXPIRED, "Codice già utilizzato.");
  }
  if (challenge.expiresAt < Date.now()) {
    throw new AuthError(AuthErrorCode.CHALLENGE_EXPIRED, "Sessione scaduta. Riprova ad accedere.");
  }

  const user = await usersRepo.findById(challenge.userId);
  // TS-0.1: l'account può essere stato disabilitato tra lo step password e la
  // verifica 2FA (finestra di 5 minuti del challenge): mai emettere la sessione
  // — tantomeno quella con claim `pa` — per un account disabilitato.
  if (!user || user.disabledAt) {
    throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Account disabilitato");
  }
  if (!user.totpEnabled || !user.totpSecretEnc) {
    throw new AuthError(AuthErrorCode.TWO_FACTOR_INVALID, "Configurazione 2FA non valida.");
  }

  // Branch: recovery code (fallback) o TOTP standard? Il metodo iniziale (password /
  // oauth_*) arriva dal challenge; un codice di backup lo sovrascrive a recovery_code.
  let methodUsed: LoginMethod = (challenge.method as LoginMethod | null) || "password";
  if (recoveryCode) {
    const ok = await useRecoveryCode(user.id, recoveryCode);
    if (!ok) {
      throw new AuthError(AuthErrorCode.RECOVERY_CODE_INVALID, "Codice di backup non valido o già usato.");
    }
    methodUsed = "recovery_code";
  } else {
    if (!code || code.length !== 6 || !/^\d{6}$/.test(code)) {
      throw new AuthError(AuthErrorCode.VALIDATION_ERROR, "Codice a 6 cifre richiesto");
    }
    let secret: string;
    try {
      secret = decryptCiphertext(user.totpSecretEnc);
    } catch {
      throw new AuthError(AuthErrorCode.TWO_FACTOR_INVALID, "Configurazione 2FA non valida.");
    }
    // Anti-replay: rifiuta i codici di uno step <= ultimo step consumato (no riuso
    // dello stesso codice nei 30s). epochTolerance resta 0 (solo step corrente).
    const result = await verify({
      token: code,
      secret,
      afterTimeStep: user.lastTotpStep ?? undefined,
    });
    if (!result.valid) {
      throw new AuthError(AuthErrorCode.TWO_FACTOR_INVALID, "Codice non valido.");
    }
    await usersRepo.setLastTotpStep(user.id, currentTotpStep());
  }

  await authChallengesRepo.consumeChallenge(challengeId);
  await usersRepo.resetFailedLoginAndSetLastLogin(user.id);

  const rememberMe = Boolean(challenge.rememberMe);

  const isAdmin = await platformAdminsRepo.isPlatformAdmin(user.id);
  if (isAdmin) {
    const sessionToken = await createSessionToken(
      {
        uid: user.id,
        email: user.email,
        name: user.displayName,
        tenantId: "system",
        role: "admin",
        pa: true,
      },
      { rememberMe }
    );
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      tenant: { id: "system", name: "Admin", slug: "admin", type: "club" },
      role: "admin",
      sessionToken,
      redirectTo: await adminRedirectTarget(user.id),
      method: methodUsed,
      rememberMe,
    };
  }

  const membershipsList = await userTenantsRepo.findAllByUserId(user.id);
  const tenantsWithMembership: { tenant: Awaited<ReturnType<typeof tenantsRepo.findById>>; role: string }[] = [];
  for (const m of membershipsList) {
    const tenant = await tenantsRepo.findById(m.tenantId);
    if (tenant) tenantsWithMembership.push({ tenant, role: m.role });
  }
  tenantsWithMembership.sort((a, b) => (a.tenant?.type === "club" ? -1 : b.tenant?.type === "club" ? 1 : 0));
  const chosen = tenantsWithMembership[0];

  if (membershipsList.length === 0 || !chosen || !chosen.tenant) {
    const sessionToken = await createSessionToken(
      {
        uid: user.id,
        email: user.email,
        name: user.displayName,
        tenantId: "system",
        role: "customer",
      },
      { rememberMe }
    );
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      tenant: { id: "system", name: "Customer", slug: "customer", type: "personal" },
      role: "customer",
      sessionToken,
      redirectTo: "/app",
      method: methodUsed,
      rememberMe,
    };
  }

  const tenant = chosen.tenant;
  const sessionToken = await createSessionToken(
    {
      uid: user.id,
      email: user.email,
      name: user.displayName,
      tenantId: tenant.id,
      role: chosen.role,
    },
    { rememberMe }
  );

  return {
    user: { id: user.id, email: user.email, displayName: user.displayName },
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      type: tenant.type,
    },
    role: chosen.role,
    sessionToken,
    redirectTo: "/app",
    method: methodUsed,
    rememberMe,
  };
}

export type MeResult = {
  user: { id: string; email: string; displayName: string };
  tenant: { id: string; name: string; slug: string; type?: string };
  role: string;
  emailVerified: boolean;
  totpEnabled: boolean;
};

export async function me(session: { uid: string; role?: string; tenantId?: string; pa?: boolean }): Promise<MeResult> {
  const user = await usersRepo.findById(session.uid);
  if (!user) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Sessione non valida");
  if (user.disabledAt) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Account disabilitato");

  // Ramo piattaforma: solo la claim `pa`, ricontrollata sul DB (mai il ruolo di tenant).
  if (session.pa === true && (await platformAdminsRepo.isPlatformAdmin(session.uid))) {
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      tenant: { id: "system", name: "Admin", slug: "admin", type: "club" },
      role: "admin",
      emailVerified: Boolean(user.emailVerifiedAt),
      totpEnabled: Boolean(user.totpEnabled),
    };
  }

  if (session.tenantId === "system" || !session.tenantId) {
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      tenant: { id: "system", name: "Customer", slug: "customer", type: "personal" },
      role: "customer",
      emailVerified: Boolean(user.emailVerifiedAt),
      totpEnabled: Boolean(user.totpEnabled),
    };
  }

  const membership = await userTenantsRepo.findByUserAndTenant(session.uid, session.tenantId);
  const tenant = await tenantsRepo.findById(session.tenantId);
  if (membership && tenant) {
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, type: tenant.type },
      role: membership.role,
      emailVerified: Boolean(user.emailVerifiedAt),
      totpEnabled: Boolean(user.totpEnabled),
    };
  }

  const fallbackMembership = await userTenantsRepo.findFirstByUserId(session.uid);
  if (!fallbackMembership) {
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      tenant: { id: "system", name: "Customer", slug: "customer", type: "personal" },
      role: "customer",
      emailVerified: Boolean(user.emailVerifiedAt),
      totpEnabled: Boolean(user.totpEnabled),
    };
  }

  const fallbackTenant = await tenantsRepo.findById(fallbackMembership.tenantId);
  if (!fallbackTenant) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Tenant non trovato");

  return {
    user: { id: user.id, email: user.email, displayName: user.displayName },
    tenant: { id: fallbackTenant.id, name: fallbackTenant.name, slug: fallbackTenant.slug, type: fallbackTenant.type },
    role: fallbackMembership.role,
    emailVerified: Boolean(user.emailVerifiedAt),
    totpEnabled: Boolean(user.totpEnabled),
  };
}

export async function resendVerificationEmail(userId: string): Promise<{ sent: boolean; error?: string }> {
  const user = await usersRepo.findById(userId);
  if (!user) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Utente non trovato");
  if (user.emailVerifiedAt) {
    return { sent: true };
  }
  const verifyToken = generateSecureToken(32);
  const verifyTokenHash = hashToken(verifyToken);
  const verifyExpiresAt = Date.now() + 24 * 60 * 60 * 1000;
  await usersRepo.setEmailVerifyToken(userId, verifyTokenHash, verifyExpiresAt);
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.VERIFY_EMAIL_BASE_URL || "http://localhost:3000";
  const verifyUrl = `${baseUrl}/api/auth/email/verify?token=${encodeURIComponent(verifyToken)}`;
  const result = await sendVerificationEmail({ to: user.email, verifyUrl, displayName: user.displayName });
  return result;
}

/** Resend verification email for pending signup (by email). No auth required. */
export async function resendVerificationEmailByEmail(email: string): Promise<{ sent: boolean; error?: string }> {
  const normalized = email.trim().toLowerCase();
  const pending = await pendingUsersRepo.findByEmail(normalized);
  if (!pending) {
    const user = await usersRepo.findByEmail(normalized);
    if (user) {
      // User already exists and, by design, is verified. Do not leak account existence.
      return { sent: true };
    }
    return { sent: true };
  }
  const verifyToken = generateSecureToken(32);
  const verifyTokenHash = hashToken(verifyToken);
  const now = new Date();
  const nowMs = now.getTime();
  const verifyExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).getTime();
  await emailVerificationTokensRepo.createToken({
    id: randomUUID(),
    pendingUserId: pending.id,
    tokenHash: verifyTokenHash,
    expiresAt: verifyExpiresAt,
    createdAt: nowMs,
    usedAt: null,
  });
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.VERIFY_EMAIL_BASE_URL || "http://localhost:3000";
  const verifyUrl = `${baseUrl}/api/auth/email/verify?token=${encodeURIComponent(verifyToken)}`;
  return sendVerificationEmail({ to: pending.email, verifyUrl, displayName: pending.displayName });
}

export type VerifyEmailResult =
  | { status: "INVALID" }
  | { status: "EXPIRED" }
  | { status: "ALREADY_VERIFIED" }
  | { status: "VERIFIED"; userId: string };

/** Double opt-in: atomically claim token then create user+tenant+membership, delete pending_user.
 * Uses synchronous better-sqlite3 transaction; concurrency-safe via claim-before-insert.
 */
export async function verifyEmail(token: string): Promise<VerifyEmailResult> {
  const tokenHash = hashToken(token);
  const now = Date.now();

  const STEP = {
    CLAIM_TOKEN: "claim_token",
    INSERT_USERS: "insert_users",
    INSERT_TENANT: "insert_tenant",
    INSERT_MEMBERSHIP: "insert_membership",
    DELETE_TOKEN_ROWS: "delete_token_rows",
    DELETE_PENDING_USER: "delete_pending_user",
  } as const;

  type ClaimFailureStatus = "INVALID" | "EXPIRED" | "ALREADY_VERIFIED";
  const sentinel = "__verifyEmailResult" as const;

  let stepFailed: string | null = null;
  let verifiedUserId: string | null = null;

  try {
    sqliteDb.transaction(() => {
      // 1. Atomically claim the token (only if unused and not expired)
      stepFailed = STEP.CLAIM_TOKEN;
      const updateResult = sqliteDb
        .prepare(
          `UPDATE email_verification_tokens
           SET used_at = ?
           WHERE token_hash = ? AND used_at IS NULL AND expires_at >= ?`
        )
        .run(now, tokenHash, now);

      if (updateResult.changes === 0) {
        const row = sqliteDb
          .prepare(
            `SELECT used_at, expires_at FROM email_verification_tokens WHERE token_hash = ?`
          )
          .get(tokenHash) as { used_at: number | null; expires_at: number } | undefined;
        if (!row) throw { [sentinel]: "INVALID" as ClaimFailureStatus };
        if (row.used_at != null) throw { [sentinel]: "ALREADY_VERIFIED" as ClaimFailureStatus };
        if (Number(row.expires_at) < now) throw { [sentinel]: "EXPIRED" as ClaimFailureStatus };
        throw { [sentinel]: "INVALID" as ClaimFailureStatus };
      }

      // 2. Get token row for pending_user_id
      const tokenRow = sqliteDb
        .prepare(
          `SELECT id, pending_user_id FROM email_verification_tokens WHERE token_hash = ?`
        )
        .get(tokenHash) as { id: string; pending_user_id: string };
      // 3. Get pending user (must exist for valid signup)
      const pending = sqliteDb
        .prepare(
          `SELECT id, email, password_hash, display_name, marketing_opt_in FROM pending_users WHERE id = ?`
        )
        .get(tokenRow.pending_user_id) as
        | { id: string; email: string; password_hash: string; display_name: string; marketing_opt_in: number | null }
        | undefined;
      if (!pending) throw { [sentinel]: "INVALID" as ClaimFailureStatus };

      const userId = randomUUID();
      const tenantId = randomUUID();
      const membershipId = randomUUID();
      const nowIso = new Date().toISOString();
      const personalSlug = `u-${userId}`;
      const marketingOptInAt = pending.marketing_opt_in ? now : null;

      // 4. Insert users -> tenant -> membership -> delete pending_user
      stepFailed = STEP.INSERT_USERS;
      sqliteDb
        .prepare(
          `INSERT INTO users (
          id, email, password_hash, display_name, phone, created_at, disabled_at,
          email_verified_at, email_verify_token_hash, email_verify_token_expires_at,
          totp_enabled, totp_secret_enc, totp_verified_at, failed_login_count, locked_until, last_login_at,
          marketing_opt_in_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          pending.email,
          pending.password_hash,
          pending.display_name,
          null,
          nowIso,
          null,
          now,
          null,
          null,
          0,
          null,
          null,
          0,
          null,
          null,
          marketingOptInAt
        );

      stepFailed = STEP.INSERT_TENANT;
      sqliteDb
        .prepare(
          `INSERT INTO tenants (id, name, slug, type, status, plan, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(tenantId, "Personal Workspace", personalSlug, "personal", "active", "default", nowIso);

      stepFailed = STEP.INSERT_MEMBERSHIP;
      sqliteDb
        .prepare(
          `INSERT INTO memberships (id, tenant_id, user_id, role, scope_type, scope_location_ids_json, created_at, revoked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(membershipId, tenantId, userId, "customer", "ALL", null, nowIso, null);

      // 5. Delete dependent token rows so we can delete pending_user (FK)
      stepFailed = STEP.DELETE_TOKEN_ROWS;
      sqliteDb.prepare(`DELETE FROM email_verification_tokens WHERE pending_user_id = ?`).run(pending.id);

      // 6. Delete pending_user (last)
      stepFailed = STEP.DELETE_PENDING_USER;
      sqliteDb.prepare(`DELETE FROM pending_users WHERE id = ?`).run(pending.id);

      verifiedUserId = userId;
    })();
  } catch (err) {
    if (err && typeof err === "object" && sentinel in err) {
      const status = (err as { [key: string]: ClaimFailureStatus })[sentinel];
      return { status };
    }
    const isFk = String(err).includes("SQLITE_CONSTRAINT_FOREIGNKEY") || String(err).includes("FOREIGN KEY");
    if (process.env.NODE_ENV !== "production") {
      console.error("[auth] verifyEmail: transaction failed", {
        step: stepFailed ?? "unknown",
        error: err,
        message: err instanceof Error ? err.message : String(err),
        isFk,
        hint: isFk
          ? "Check order: users -> tenant -> membership -> delete tokens -> delete pending_user"
          : undefined,
      });
    }
    return { status: "INVALID" };
  }

  return { status: "VERIFIED", userId: verifiedUserId! };
}

export type TwoFASetupResult = { otpauthUrl: string; secret: string };

export async function twoFASetup(userId: string): Promise<TwoFASetupResult> {
  const user = await usersRepo.findById(userId);
  if (!user) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Utente non trovato");
  const secret = generateSecret();
  const appName = "Tavo";
  const otpauthUrl = generateURI({ issuer: appName, label: user.email, secret });
  const enc = encryptPlaintext(secret);
  await usersRepo.setTotpSecret(userId, enc);
  return { otpauthUrl, secret };
}

export async function twoFAEnable(userId: string, code: string): Promise<void> {
  const user = await usersRepo.findById(userId);
  if (!user || !user.totpSecretEnc) throw new AuthError(AuthErrorCode.TWO_FACTOR_INVALID, "Completa prima la configurazione 2FA.");
  let secret: string;
  try {
    secret = decryptCiphertext(user.totpSecretEnc);
  } catch {
    throw new AuthError(AuthErrorCode.TWO_FACTOR_INVALID, "Configurazione non valida.");
  }
  const result = await verify({ token: code, secret, afterTimeStep: user.lastTotpStep ?? undefined });
  if (!result.valid) throw new AuthError(AuthErrorCode.TWO_FACTOR_INVALID, "Codice non valido.");
  await usersRepo.setTotpEnabled(userId, true);
  await usersRepo.setLastTotpStep(userId, currentTotpStep());
  await recordAuthEvent(userId, "auth.2fa_enabled");
}

export async function twoFADisable(userId: string, code: string): Promise<void> {
  const user = await usersRepo.findById(userId);
  if (!user || !user.totpEnabled || !user.totpSecretEnc) {
    throw new AuthError(AuthErrorCode.TWO_FACTOR_INVALID, "2FA non attiva.");
  }
  let secret: string;
  try {
    secret = decryptCiphertext(user.totpSecretEnc);
  } catch {
    throw new AuthError(AuthErrorCode.TWO_FACTOR_INVALID, "Configurazione non valida.");
  }
  const result = await verify({ token: code, secret, afterTimeStep: user.lastTotpStep ?? undefined });
  if (!result.valid) throw new AuthError(AuthErrorCode.TWO_FACTOR_INVALID, "Codice non valido.");
  await usersRepo.setTotpEnabled(userId, false);
  // Disabilitare 2FA invalida i codici di backup: non devono restare utilizzabili.
  await recoveryCodesRepo.deleteAllForUser(userId);
  await recordAuthEvent(userId, "auth.2fa_disabled");
}

/* ============================================================
 * OAuth login (Google / Apple / Microsoft)
 *
 * Flow:
 *   1. Cerca oauth_account per (provider, sub).
 *      - Trovato → login dell'utente collegato.
 *   2. Non trovato → cerca user per email del provider.
 *      a) User esistente con emailVerifiedAt + provider.emailVerified=true →
 *         auto-link (crea oauth_account) e login.
 *      b) User esistente non verificato OPPURE provider non ha verificato l'email →
 *         errore OAUTH_LINK_NEEDS_VERIFICATION (l'utente deve verificare prima il
 *         metodo originale).
 *      c) User non esistente → crea nuovo user (password placeholder, email gia'
 *         verificata se provider conferma), crea oauth_account, login.
 *
 * 2FA: rispettata anche su OAuth login (challenge twoFactorRequired).
 * ============================================================ */

export type OAuthLoginInput = {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
};

const OAUTH_LOGIN_METHOD: Record<OAuthProvider, LoginMethod> = {
  google: "oauth_google",
  apple: "oauth_apple",
  microsoft: "oauth_microsoft",
};

export async function oauthLogin(
  input: OAuthLoginInput,
  opts?: { rememberMe?: boolean }
): Promise<LoginResult> {
  const { provider, providerAccountId, email, emailVerified, name } = input;
  const buildOpts = { rememberMe: opts?.rememberMe ?? false, method: OAUTH_LOGIN_METHOD[provider] };

  // Step 1: utente gia' linkato a questo account OAuth?
  const existingLink = await oauthAccountsRepo.findByProviderAndSub(provider, providerAccountId);
  if (existingLink) {
    const user = await usersRepo.findById(existingLink.userId);
    if (!user) {
      // Inconsistenza: account OAuth orfano. Pulisce e prosegue come nuovo login.
      throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Account collegato non trovato.");
    }
    if (user.disabledAt) {
      throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Account disabilitato");
    }
    await oauthAccountsRepo.touchLastUsed(existingLink.id, Date.now());
    return buildLoginResultForUser(user.id, buildOpts);
  }

  // Step 2: serve l'email del provider per fare il match o creare l'utente.
  if (!email) {
    throw new AuthError(
      AuthErrorCode.VALIDATION_ERROR,
      "Il provider non ha fornito un'email. Riprova consentendo la condivisione dell'email."
    );
  }

  if (!emailVerified) {
    // Non vogliamo creare un account su un'email non verificata dal provider:
    // un utente potrebbe rivendicare l'email di un altro.
    throw new AuthError(
      AuthErrorCode.OAUTH_PROVIDER_EMAIL_UNVERIFIED,
      "Il provider non ha verificato la tua email. Verificala prima di accedere con questo metodo."
    );
  }

  const normalizedEmail = email.trim().toLowerCase();
  const userByEmail = await usersRepo.findByEmail(normalizedEmail);

  // Step 2a: user esistente verificato → auto-link
  if (userByEmail && userByEmail.emailVerifiedAt) {
    if (userByEmail.disabledAt) {
      throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Account disabilitato");
    }
    const now = Date.now();
    await oauthAccountsRepo.linkAccount({
      id: randomUUID(),
      userId: userByEmail.id,
      provider,
      providerAccountId,
      email: normalizedEmail,
      createdAt: now,
      lastUsedAt: now,
    });
    await recordAuthEvent(userByEmail.id, "auth.oauth_linked", { provider });
    return buildLoginResultForUser(userByEmail.id, buildOpts);
  }

  // Step 2b: user esistente NON verificato → blocco esplicito
  if (userByEmail && !userByEmail.emailVerifiedAt) {
    throw new AuthError(
      AuthErrorCode.OAUTH_LINK_NEEDS_VERIFICATION,
      "Esiste gia' un account con questa email non ancora verificato. Verifica l'email tramite il link che ti abbiamo inviato e riprova."
    );
  }

  // Step 2c: user non esistente → crea
  const newUserId = randomUUID();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const displayName = (name?.trim() || normalizedEmail.split("@")[0] || "Utente").slice(0, 80);

  await usersRepo.createUser({
    id: newUserId,
    email: normalizedEmail,
    passwordHash: OAUTH_ONLY_PASSWORD_HASH,
    displayName,
    createdAt: nowIso,
    emailVerifiedAt: nowMs,
    totpEnabled: false,
    failedLoginCount: 0,
  });

  await oauthAccountsRepo.linkAccount({
    id: randomUUID(),
    userId: newUserId,
    provider,
    providerAccountId,
    email: normalizedEmail,
    createdAt: nowMs,
    lastUsedAt: nowMs,
  });
  await recordAuthEvent(newUserId, "auth.oauth_linked", { provider, firstSignup: true });

  return buildLoginResultForUser(newUserId, buildOpts);
}

/**
 * Ricicla la logica di "login riuscito" (post-password o post-OAuth):
 * sceglie tenant/role di default, gestisce admin, customer-only, 2FA challenge.
 *
 * NOTA: NON fa il password check. Va chiamato solo dopo aver gia' verificato
 * l'autenticazione con altro mezzo.
 */
async function buildLoginResultForUser(
  userId: string,
  opts?: { rememberMe?: boolean; method?: LoginMethod }
): Promise<LoginResult> {
  const rememberMe = opts?.rememberMe ?? false;
  const user = await usersRepo.findById(userId);
  if (!user) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Utente non trovato");
  if (user.disabledAt) throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Account disabilitato");

  // Se 2FA attivo, emette challenge anche su OAuth (defense-in-depth) e PRIMA del
  // ramo platform admin (TS-0.1: l'admin non deve bypassare il TOTP; la sessione
  // con claim `pa` la emette verify2fa). rememberMe + method propagati al challenge:
  // verify2fa li rilegge per la durata cookie e per registrare il metodo reale
  // (oauth_*) in login_history.
  if (user.totpEnabled) {
    const challengeId = randomUUID();
    const expiresAt = Date.now() + 5 * 60 * 1000;
    await authChallengesRepo.createChallenge({
      id: challengeId,
      userId: user.id,
      type: "2fa",
      expiresAt,
      consumedAt: null,
      createdAt: Date.now(),
      rememberMe,
      method: opts?.method ?? "password",
    });
    return { twoFactorRequired: true as const, challengeId };
  }

  const isAdmin = await platformAdminsRepo.isPlatformAdmin(user.id);
  if (isAdmin) {
    await usersRepo.resetFailedLoginAndSetLastLogin(user.id);
    const sessionToken = await createSessionToken(
      {
        uid: user.id,
        email: user.email,
        name: user.displayName,
        tenantId: "system",
        role: "admin",
        pa: true,
      },
      { rememberMe }
    );
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      tenant: { id: "system", name: "Admin", slug: "admin", type: "club" },
      role: "admin",
      sessionToken,
      redirectTo: await adminRedirectTarget(user.id),
      rememberMe,
    };
  }

  const membershipsList = await userTenantsRepo.findAllByUserId(user.id);
  const tenantsWithMembership: { tenant: Awaited<ReturnType<typeof tenantsRepo.findById>>; role: string }[] = [];
  for (const m of membershipsList) {
    const tenant = await tenantsRepo.findById(m.tenantId);
    if (tenant) tenantsWithMembership.push({ tenant, role: m.role });
  }
  tenantsWithMembership.sort((a, b) => (a.tenant?.type === "club" ? -1 : b.tenant?.type === "club" ? 1 : 0));
  const chosen = tenantsWithMembership[0];

  await usersRepo.resetFailedLoginAndSetLastLogin(user.id);

  if (membershipsList.length === 0 || !chosen || !chosen.tenant) {
    const sessionToken = await createSessionToken(
      {
        uid: user.id,
        email: user.email,
        name: user.displayName,
        tenantId: "system",
        role: "customer",
      },
      { rememberMe }
    );
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      tenant: { id: "system", name: "Customer", slug: "customer", type: "personal" },
      role: "customer",
      sessionToken,
      redirectTo: "/app",
      rememberMe,
    };
  }

  const tenant = chosen.tenant;
  const sessionToken = await createSessionToken(
    {
      uid: user.id,
      email: user.email,
      name: user.displayName,
      tenantId: tenant.id,
      role: chosen.role,
    },
    { rememberMe }
  );

  return {
    user: { id: user.id, email: user.email, displayName: user.displayName },
    tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, type: tenant.type },
    role: chosen.role,
    sessionToken,
    redirectTo: "/app",
    rememberMe,
  };
}

/* ============================================================
 * Password reset (forgot/reset password)
 * ============================================================ */

const requestPasswordResetSchema = z.object({
  email: z.string().email("Email non valida").transform((s) => s.trim().toLowerCase()),
});

/**
 * Genera token di reset e invia email.
 * Anti-enumeration: ritorna SEMPRE successo, anche se l'email non esiste o l'utente
 * e' OAuth-only. La presenza dell'email nel sistema non deve essere rivelabile.
 */
export async function requestPasswordReset(input: z.infer<typeof requestPasswordResetSchema>): Promise<void> {
  const parsed = requestPasswordResetSchema.safeParse(input);
  if (!parsed.success) {
    throw new AuthError(AuthErrorCode.VALIDATION_ERROR, "Email non valida");
  }
  const { email } = parsed.data;

  const user = await usersRepo.findByEmail(email);
  if (!user || user.disabledAt) {
    // Best-effort: no-op silenzioso. Non riveliamo l'esistenza dell'utente.
    return;
  }

  const now = Date.now();
  const expiresAt = now + 60 * 60 * 1000; // 1h
  const token = generateSecureToken(32);
  const tokenHash = hashToken(token);

  await passwordResetTokensRepo.createToken({
    id: randomUUID(),
    userId: user.id,
    tokenHash,
    expiresAt,
    usedAt: null,
    createdAt: now,
  });

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const resetUrl = `${baseUrl}/password/reset?token=${encodeURIComponent(token)}`;

  try {
    await sendPasswordResetEmail({
      to: user.email,
      resetUrl,
      displayName: user.displayName,
    });
  } catch (err) {
    // Best-effort: non rivelare l'errore. Logga solo lato server.
    console.error("[auth] sendPasswordResetEmail failed:", err);
  }
}

const resetPasswordSchema = z.object({
  token: z.string().min(16, "Token non valido"),
  newPassword: z.string().min(8, "Password almeno 8 caratteri"),
});

export async function resetPassword(input: z.infer<typeof resetPasswordSchema>): Promise<void> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.flatten().fieldErrors;
    const msg = Object.values(first).flat().join(" ") || "Dati non validi";
    throw new AuthError(AuthErrorCode.VALIDATION_ERROR, msg, parsed.error.flatten());
  }
  const { token, newPassword } = parsed.data;

  const tokenHash = hashToken(token);
  const row = await passwordResetTokensRepo.findByTokenHash(tokenHash);
  if (!row) throw new AuthError(AuthErrorCode.PASSWORD_RESET_TOKEN_INVALID, "Link non valido o gia' usato");
  if (row.usedAt) throw new AuthError(AuthErrorCode.PASSWORD_RESET_TOKEN_INVALID, "Link gia' utilizzato");
  if (row.expiresAt < Date.now()) {
    throw new AuthError(AuthErrorCode.PASSWORD_RESET_TOKEN_INVALID, "Link scaduto. Richiedine uno nuovo.");
  }

  const user = await usersRepo.findById(row.userId);
  if (!user || user.disabledAt) {
    throw new AuthError(AuthErrorCode.PASSWORD_RESET_TOKEN_INVALID, "Utente non valido");
  }

  const passwordHash = await hash(newPassword, SALT_ROUNDS);
  await usersRepo.updatePassword(user.id, passwordHash);
  // Session revocation: un reset password invalida tutte le sessioni già emesse
  // (l'attaccante con un cookie rubato perde l'accesso dopo il reset).
  await usersRepo.bumpTokensValidAfter(user.id, Date.now());
  await passwordResetTokensRepo.markUsed(row.id, Date.now());
  // Invalida tutti gli altri token reset di questo utente (one-shot rinforzato).
  await passwordResetTokensRepo.invalidateAllForUser(user.id, Date.now());

  // Se l'utente era OAuth-only (mai verificato via email), ora ha confermato il
  // controllo dell'email impostando una password → marca come verificata.
  if (!user.emailVerifiedAt) {
    await usersRepo.markEmailVerified(user.id, Date.now());
  }
}

/* ============================================================
 * Account self-service: change password / update profile / delete
 * ============================================================ */

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Password attuale richiesta"),
  newPassword: z.string().min(8, "Nuova password almeno 8 caratteri"),
});

/**
 * Cambio password autenticato (l'utente conosce la corrente).
 * Per utenti OAuth-only (passwordHash = "oauth-only:noop") la corrente non e'
 * mai matchabile → in quel caso bisogna usare /password/dimenticata invece.
 */
export async function changePassword(
  userId: string,
  input: z.infer<typeof changePasswordSchema>
): Promise<void> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.flatten().fieldErrors;
    const msg = Object.values(first).flat().join(" ") || "Dati non validi";
    throw new AuthError(AuthErrorCode.VALIDATION_ERROR, msg, parsed.error.flatten());
  }
  const { currentPassword, newPassword } = parsed.data;

  const user = await usersRepo.findById(userId);
  if (!user || user.disabledAt) {
    throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Utente non valido");
  }

  // OAuth-only: bcrypt.compare ritorna sempre false sul placeholder
  const valid = await compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Password attuale non corretta");
  }

  if (currentPassword === newPassword) {
    throw new AuthError(
      AuthErrorCode.VALIDATION_ERROR,
      "La nuova password deve essere diversa dalla corrente"
    );
  }

  const passwordHash = await hash(newPassword, SALT_ROUNDS);
  await usersRepo.updatePassword(user.id, passwordHash);
  // Session revocation: invalida le sessioni emesse prima del cambio. La route
  // /api/auth/password/change riemette un cookie fresco nello stesso secondo, così
  // la sessione corrente dell'utente resta valida ma le altre (es. cookie rubato) no.
  await usersRepo.bumpTokensValidAfter(user.id, Date.now());
  // Best-effort: invalida tutti i token reset esistenti (sanitario).
  await passwordResetTokensRepo.invalidateAllForUser(user.id, Date.now());
  await recordAuthEvent(user.id, "auth.password_changed");
}

const updateProfileSchema = z.object({
  displayName: z
    .string()
    .min(1, "Nome richiesto")
    .max(80, "Nome troppo lungo (max 80)")
    .transform((s) => s.trim())
    .optional(),
  phone: z
    .string()
    .max(40, "Telefono troppo lungo")
    .transform((s) => s.trim())
    .optional()
    .nullable(),
});

export async function updateProfile(
  userId: string,
  input: z.infer<typeof updateProfileSchema>
): Promise<void> {
  const parsed = updateProfileSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.flatten().fieldErrors;
    const msg = Object.values(first).flat().join(" ") || "Dati non validi";
    throw new AuthError(AuthErrorCode.VALIDATION_ERROR, msg, parsed.error.flatten());
  }
  const user = await usersRepo.findById(userId);
  if (!user || user.disabledAt) {
    throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Utente non valido");
  }
  await usersRepo.updateProfile(user.id, {
    displayName: parsed.data.displayName,
    phone: parsed.data.phone === undefined ? undefined : parsed.data.phone || null,
  });
  await recordAuthEvent(user.id, "auth.profile_updated", {
    changedFields: Object.keys(parsed.data),
  });
}

const deleteAccountSchema = z.object({
  /** Conferma password per utenti email/password. Per OAuth-only puo' essere undefined. */
  password: z.string().optional(),
});

/**
 * Elimina (soft) l'account. Impostando users.disabled_at l'utente non puo' piu'
 * fare login (login.ts gia' rifiuta utenti con disabledAt set).
 */
export async function deleteAccount(
  userId: string,
  input: z.infer<typeof deleteAccountSchema>
): Promise<void> {
  const user = await usersRepo.findById(userId);
  if (!user || user.disabledAt) {
    throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Utente non valido");
  }

  const isOauthOnly = user.passwordHash === "oauth-only:noop";
  if (!isOauthOnly) {
    if (!input.password) {
      throw new AuthError(AuthErrorCode.VALIDATION_ERROR, "Conferma con la password per procedere");
    }
    const valid = await compare(input.password, user.passwordHash);
    if (!valid) {
      throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Password non corretta");
    }
  }

  await usersRepo.softDelete(user.id, new Date().toISOString());
  await recordAuthEvent(user.id, "auth.account_deleted");
}

/* ============================================================
 * Email change (con verifica sul nuovo indirizzo)
 * ============================================================ */

const requestEmailChangeSchema = z.object({
  newEmail: z.string().email("Email non valida").transform((s) => s.trim().toLowerCase()),
});

/**
 * Genera token cambio email e invia il link al NUOVO indirizzo.
 * Anti-enumeration: ritorna successo silenziosamente se la nuova email e' gia'
 * presa da un altro utente, ma non spedisce l'email (logga lato server).
 */
export async function requestEmailChange(
  userId: string,
  input: z.infer<typeof requestEmailChangeSchema>
): Promise<void> {
  const parsed = requestEmailChangeSchema.safeParse(input);
  if (!parsed.success) {
    throw new AuthError(AuthErrorCode.VALIDATION_ERROR, "Email non valida");
  }
  const { newEmail } = parsed.data;

  const user = await usersRepo.findById(userId);
  if (!user || user.disabledAt) {
    throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Utente non valido");
  }
  if (user.email === newEmail) {
    throw new AuthError(AuthErrorCode.VALIDATION_ERROR, "Stesso indirizzo email corrente");
  }

  // Check email gia' usata da un altro utente
  const existing = await usersRepo.findByEmail(newEmail);
  if (existing && existing.id !== userId) {
    // Soft-fail: rispondiamo ok ma non spediamo l'email.
    console.warn("[auth] requestEmailChange: target email already taken", { userId, newEmail });
    return;
  }

  const now = Date.now();
  const expiresAt = now + 60 * 60 * 1000; // 1h
  const token = generateSecureToken(32);
  const tokenHash = hashToken(token);

  await emailChangeRequestsRepo.createRequest({
    id: randomUUID(),
    userId: user.id,
    newEmail,
    tokenHash,
    expiresAt,
    usedAt: null,
    createdAt: now,
  });

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const verifyUrl = `${baseUrl}/api/auth/email/change/verify?token=${encodeURIComponent(token)}`;
  try {
    await sendEmailChangeVerificationEmail({
      to: newEmail,
      verifyUrl,
      displayName: user.displayName,
      currentEmail: user.email,
    });
  } catch (err) {
    console.error("[auth] sendEmailChangeVerificationEmail failed:", err);
  }
  await recordAuthEvent(user.id, "auth.email_change_requested", { to: newEmail });
}

/** Conferma il cambio email: token valido + nuova email ancora libera → aggiorna users.email. */
export async function confirmEmailChange(token: string): Promise<{ userId: string; newEmail: string }> {
  const tokenHash = hashToken(token);
  const row = await emailChangeRequestsRepo.findByTokenHash(tokenHash);
  if (!row) throw new AuthError(AuthErrorCode.EMAIL_CHANGE_TOKEN_INVALID, "Link non valido");
  if (row.usedAt) throw new AuthError(AuthErrorCode.EMAIL_CHANGE_TOKEN_INVALID, "Link gia' utilizzato");
  if (row.expiresAt < Date.now()) {
    throw new AuthError(AuthErrorCode.EMAIL_CHANGE_TOKEN_INVALID, "Link scaduto. Richiedi un nuovo cambio email.");
  }

  // Verifica race: l'email potrebbe essere stata presa da un altro utente nel frattempo.
  const conflict = await usersRepo.findByEmail(row.newEmail);
  if (conflict && conflict.id !== row.userId) {
    // Consuma comunque la richiesta: altrimenti resta PENDING per sempre e impedisce
    // all'utente di richiedere un nuovo cambio verso lo stesso indirizzo.
    await emailChangeRequestsRepo.markUsed(row.id, Date.now());
    throw new AuthError(AuthErrorCode.EMAIL_CHANGE_EMAIL_TAKEN, "Questa email e' gia' associata a un altro account");
  }

  await usersRepo.updateEmail(row.userId, row.newEmail);
  await emailChangeRequestsRepo.markUsed(row.id, Date.now());
  await emailChangeRequestsRepo.invalidatePendingForUser(row.userId, Date.now());
  await recordAuthEvent(row.userId, "auth.email_changed", { newEmail: row.newEmail });

  return { userId: row.userId, newEmail: row.newEmail };
}

/* ============================================================
 * Recovery codes 2FA
 * ============================================================ */

/**
 * Formato del codice in chiaro mostrato all'utente: 16 hex (64 bit) in 4 gruppi da 4,
 * es. "A1B2-C3D4-E5F6-7890". Prima si troncava a 8 char (32 bit) → entropia
 * insufficiente; ora si conservano tutti i 64 bit del token sorgente.
 */
function formatRecoveryCode(raw: string): string {
  const clean = raw.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 16);
  return clean.match(/.{1,4}/g)?.join("-") ?? clean;
}

/** Hash di un recovery code (case-insensitive, no dash). */
function hashRecoveryCode(raw: string): string {
  return hashToken(raw.replace(/[^a-z0-9]/gi, "").toUpperCase());
}

/**
 * Genera 10 nuovi recovery codes per l'utente. Cancella i precedenti.
 * Ritorna i codici in chiaro per essere mostrati una sola volta.
 */
export async function generateRecoveryCodes(userId: string): Promise<string[]> {
  const user = await usersRepo.findById(userId);
  if (!user || user.disabledAt) {
    throw new AuthError(AuthErrorCode.INVALID_CREDENTIALS, "Utente non valido");
  }
  if (!user.totpEnabled) {
    throw new AuthError(AuthErrorCode.TWO_FA_NOT_ENABLED, "Attiva prima la 2FA");
  }

  await recoveryCodesRepo.deleteAllForUser(userId);

  const now = Date.now();
  const plainCodes: string[] = [];
  const rows = Array.from({ length: 10 }, () => {
    const plain = formatRecoveryCode(generateSecureToken(8));
    plainCodes.push(plain);
    return {
      id: randomUUID(),
      userId,
      codeHash: hashRecoveryCode(plain),
      usedAt: null as number | null,
      createdAt: now,
    };
  });
  await recoveryCodesRepo.insertBatch(rows);
  await recordAuthEvent(userId, "auth.recovery_codes_regenerated");
  return plainCodes;
}

/**
 * Usa un recovery code per completare un challenge 2FA.
 * Ritorna true se il codice e' valido e viene consumato.
 */
export async function useRecoveryCode(userId: string, rawCode: string): Promise<boolean> {
  if (!rawCode?.trim()) return false;
  const codeHash = hashRecoveryCode(rawCode);
  const match = await recoveryCodesRepo.findUnusedByHash(userId, codeHash);
  if (!match) return false;
  await recoveryCodesRepo.markUsed(match.id, Date.now());
  return true;
}

/** Numero di recovery codes ancora utilizzabili (per UI). 0 se la 2FA non è attiva. */
export async function countRecoveryCodes(userId: string): Promise<number> {
  const user = await usersRepo.findById(userId);
  if (!user || !user.totpEnabled) return 0;
  return recoveryCodesRepo.countUnused(userId);
}

/* ============================================================
 * Login history
 * ============================================================ */

export type LoginMethod =
  | "password"
  | "oauth_google"
  | "oauth_apple"
  | "oauth_microsoft"
  | "recovery_code"
  | "pin";

/**
 * Registra un evento di login (success o failure) nello storico accessi.
 * Best-effort: non blocca il flusso di login se la write fallisce.
 */
export async function recordLogin(
  userId: string,
  method: LoginMethod,
  context?: { ipAddress?: string | null; userAgent?: string | null; success?: boolean }
): Promise<void> {
  try {
    await loginHistoryRepo.record({
      id: randomUUID(),
      userId,
      loggedInAt: Date.now(),
      method,
      success: context?.success ?? true,
      ipAddress: context?.ipAddress ?? null,
      userAgent: context?.userAgent ?? null,
    });
  } catch (err) {
    console.warn("[auth] recordLogin failed (best-effort)", { userId, method, err });
  }
}

export async function getRecentLoginHistory(userId: string, limit = 20) {
  return loginHistoryRepo.findRecentForUser(userId, limit);
}
