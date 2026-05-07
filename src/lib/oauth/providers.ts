/**
 * OAuth provider helpers (Google, Apple, Microsoft).
 *
 * Tutti e tre seguono OpenID Connect ma con qualche peculiarita':
 *  - Google      : OIDC standard + PKCE (S256)
 *  - Microsoft   : OIDC standard + PKCE (S256), tenant "common" o organizzativo
 *  - Apple       : OIDC + PKCE + form_post + client_secret JWT firmato ES256
 *
 * Per ogni provider esponiamo:
 *  - isConfigured()      : env vars necessarie presenti?
 *  - buildAuthorizeUrl() : URL a cui redirigere l'utente per /start
 *  - exchangeCode()      : scambia code -> tokens, ritorna i claims utente
 *
 * I claims utente sono estratti dall'id_token (JWT). NON verifichiamo la firma
 * perche' l'id_token arriva in risposta diretta a una chiamata HTTPS autenticata
 * con client_secret all'endpoint /token del provider — il canale e' considerato
 * trusted. (Se in futuro si vuole irrigidire, jose.jwtVerify + remote JWKS.)
 *
 * Per generare codeVerifier/codeChallenge usare le helper in ./pkce.
 */
import * as jose from "jose";

export type OAuthProvider = "google" | "apple" | "microsoft";

export type OAuthUserInfo = {
  /** "sub" claim — id stabile dell'utente presso il provider. */
  sub: string;
  /** Email dell'utente (puo' essere null per Apple "private relay" non desiderato, ma in pratica sempre presente). */
  email: string | null;
  /** True se il provider conferma che l'email e' verificata. */
  emailVerified: boolean;
  /** Display name se disponibile (Google/Microsoft sempre, Apple solo al primo login via form). */
  name: string | null;
};

type ExchangeArgs = { code: string; codeVerifier: string; redirectUri: string };
type AuthorizeArgs = { state: string; codeChallenge: string; redirectUri: string };

/* ============================================================
 * Public API
 * ============================================================ */

export function isProviderConfigured(provider: OAuthProvider): boolean {
  switch (provider) {
    case "google":
      return Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET);
    case "microsoft":
      return Boolean(
        process.env.MICROSOFT_OAUTH_CLIENT_ID && process.env.MICROSOFT_OAUTH_CLIENT_SECRET
      );
    case "apple":
      return Boolean(
        process.env.APPLE_OAUTH_CLIENT_ID &&
          process.env.APPLE_OAUTH_TEAM_ID &&
          process.env.APPLE_OAUTH_KEY_ID &&
          process.env.APPLE_OAUTH_PRIVATE_KEY
      );
  }
}

export function buildAuthorizeUrl(provider: OAuthProvider, args: AuthorizeArgs): string {
  switch (provider) {
    case "google":
      return buildGoogleAuthorizeUrl(args);
    case "microsoft":
      return buildMicrosoftAuthorizeUrl(args);
    case "apple":
      return buildAppleAuthorizeUrl(args);
  }
}

export async function exchangeCode(
  provider: OAuthProvider,
  args: ExchangeArgs
): Promise<OAuthUserInfo> {
  switch (provider) {
    case "google":
      return exchangeGoogleCode(args);
    case "microsoft":
      return exchangeMicrosoftCode(args);
    case "apple":
      return exchangeAppleCode(args);
  }
}

/* ============================================================
 * Google
 * ============================================================ */

function buildGoogleAuthorizeUrl({ state, codeChallenge, redirectUri }: AuthorizeArgs): string {
  const params = new URLSearchParams({
    client_id: requireEnv("GOOGLE_OAUTH_CLIENT_ID"),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    access_type: "online",
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function exchangeGoogleCode({ code, codeVerifier, redirectUri }: ExchangeArgs): Promise<OAuthUserInfo> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requireEnv("GOOGLE_OAUTH_CLIENT_ID"),
      client_secret: requireEnv("GOOGLE_OAUTH_CLIENT_SECRET"),
      code,
      code_verifier: codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
  });
  if (!res.ok) {
    const body = await safeText(res);
    throw new Error(`Google token exchange failed (${res.status}): ${body}`);
  }
  const tokens = (await res.json()) as { id_token?: string };
  if (!tokens.id_token) throw new Error("Google did not return an id_token");
  const claims = jose.decodeJwt(tokens.id_token) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  if (!claims.sub) throw new Error("Google id_token missing sub");
  return {
    sub: claims.sub,
    email: claims.email ?? null,
    emailVerified: claims.email_verified === true,
    name: claims.name ?? null,
  };
}

/* ============================================================
 * Microsoft (Azure AD / Microsoft consumer accounts)
 * ============================================================ */

function microsoftTenant(): string {
  return process.env.MICROSOFT_OAUTH_TENANT_ID || "common";
}

function buildMicrosoftAuthorizeUrl({ state, codeChallenge, redirectUri }: AuthorizeArgs): string {
  const params = new URLSearchParams({
    client_id: requireEnv("MICROSOFT_OAUTH_CLIENT_ID"),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    response_mode: "query",
    prompt: "select_account",
  });
  return `https://login.microsoftonline.com/${microsoftTenant()}/oauth2/v2.0/authorize?${params.toString()}`;
}

async function exchangeMicrosoftCode({
  code,
  codeVerifier,
  redirectUri,
}: ExchangeArgs): Promise<OAuthUserInfo> {
  const res = await fetch(
    `https://login.microsoftonline.com/${microsoftTenant()}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: requireEnv("MICROSOFT_OAUTH_CLIENT_ID"),
        client_secret: requireEnv("MICROSOFT_OAUTH_CLIENT_SECRET"),
        code,
        code_verifier: codeVerifier,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
        scope: "openid email profile",
      }),
    }
  );
  if (!res.ok) {
    const body = await safeText(res);
    throw new Error(`Microsoft token exchange failed (${res.status}): ${body}`);
  }
  const tokens = (await res.json()) as { id_token?: string };
  if (!tokens.id_token) throw new Error("Microsoft did not return an id_token");
  const claims = jose.decodeJwt(tokens.id_token) as {
    sub?: string;
    email?: string;
    preferred_username?: string;
    name?: string;
  };
  if (!claims.sub) throw new Error("Microsoft id_token missing sub");
  // Microsoft AAD non emette email_verified; consideriamo verificate le email AAD/MSA.
  return {
    sub: claims.sub,
    email: claims.email ?? claims.preferred_username ?? null,
    emailVerified: true,
    name: claims.name ?? null,
  };
}

/* ============================================================
 * Apple (Sign in with Apple)
 * ============================================================ */

function buildAppleAuthorizeUrl({ state, codeChallenge, redirectUri }: AuthorizeArgs): string {
  const params = new URLSearchParams({
    client_id: requireEnv("APPLE_OAUTH_CLIENT_ID"),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "name email",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    response_mode: "form_post",
  });
  return `https://appleid.apple.com/auth/authorize?${params.toString()}`;
}

async function exchangeAppleCode({ code, codeVerifier, redirectUri }: ExchangeArgs): Promise<OAuthUserInfo> {
  const clientSecret = await generateAppleClientSecret();
  const res = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requireEnv("APPLE_OAUTH_CLIENT_ID"),
      client_secret: clientSecret,
      code,
      code_verifier: codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
  });
  if (!res.ok) {
    const body = await safeText(res);
    throw new Error(`Apple token exchange failed (${res.status}): ${body}`);
  }
  const tokens = (await res.json()) as { id_token?: string };
  if (!tokens.id_token) throw new Error("Apple did not return an id_token");
  const claims = jose.decodeJwt(tokens.id_token) as {
    sub?: string;
    email?: string;
    /** Apple emette "true"/"false" come stringa (non boolean). */
    email_verified?: boolean | string;
  };
  if (!claims.sub) throw new Error("Apple id_token missing sub");
  return {
    sub: claims.sub,
    email: claims.email ?? null,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    // Apple non include "name" nell'id_token: arriva via form POST al PRIMO login.
    // Attualmente non lo persistiamo (default = email). In futuro si puo' leggere
    // request.formData() in /callback e passare displayName a oauthLogin.
    name: null,
  };
}

/**
 * Apple richiede client_secret come JWT ES256 firmato con la private key.
 * Generato al volo (massimo 6 mesi di validita', noi usiamo 5 minuti per sicurezza).
 */
async function generateAppleClientSecret(): Promise<string> {
  const teamId = requireEnv("APPLE_OAUTH_TEAM_ID");
  const keyId = requireEnv("APPLE_OAUTH_KEY_ID");
  const clientId = requireEnv("APPLE_OAUTH_CLIENT_ID");
  const privateKeyPem = requireEnv("APPLE_OAUTH_PRIVATE_KEY");

  // La env var puo' contenere "\n" letterali se incollata da .env: normalizza.
  const pem = privateKeyPem.replace(/\\n/g, "\n");
  const privateKey = await jose.importPKCS8(pem, "ES256");

  const now = Math.floor(Date.now() / 1000);
  return new jose.SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: keyId })
    .setIssuer(teamId)
    .setIssuedAt(now)
    .setExpirationTime(now + 5 * 60)
    .setAudience("https://appleid.apple.com")
    .setSubject(clientId)
    .sign(privateKey);
}

/* ============================================================
 * Helpers
 * ============================================================ */

function requireEnv(key: string): string {
  const v = process.env[key];
  if (!v) throw new Error(`Missing env var ${key}`);
  return v;
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "<unreadable>";
  }
}
