/**
 * GET (Google/Microsoft) e POST (Apple form_post) /api/auth/oauth/:provider/callback
 *
 * Riceve `code` e `state` dal provider:
 *   1. Verifica che `state` esista in DB e non sia scaduto, poi lo consuma (one-shot).
 *   2. Scambia `code` per id_token usando il code_verifier salvato (PKCE).
 *   3. Chiama auth.service.oauthLogin con i claims utente.
 *   4. Su successo: setta cookie sessione e redirige a redirectTo (default /app).
 *      Su 2FA: redirige a /accedi?oauth_2fa=<challengeId> (per ora).
 *      Su errore: redirige a /accedi?oauth_error=<code>.
 */
import { NextRequest, NextResponse } from "next/server";
import * as oauthStatesRepo from "@/repos/oauthStates.repo";
import { exchangeCode, type OAuthProvider } from "@/lib/oauth/providers";
import {
  oauthLogin,
  recordLogin,
  AuthError,
  AuthErrorCode,
} from "@/services/auth.service";
import { getCookieName, getCookieOptions } from "@/lib/auth";

function readContext(req: NextRequest): { ipAddress: string | null; userAgent: string | null } {
  const xfwd = req.headers.get("x-forwarded-for");
  const ipAddress = xfwd ? xfwd.split(",")[0]?.trim() ?? null : req.headers.get("x-real-ip");
  const userAgent = req.headers.get("user-agent");
  return { ipAddress, userAgent };
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_PROVIDERS: OAuthProvider[] = ["google", "apple", "microsoft"];

function getBaseUrl(req: NextRequest): string {
  return process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;
}

async function readParams(request: NextRequest): Promise<{ code: string | null; state: string | null }> {
  if (request.method === "POST") {
    // Apple usa form_post: application/x-www-form-urlencoded
    const form = await request.formData();
    return {
      code: (form.get("code") as string | null) ?? null,
      state: (form.get("state") as string | null) ?? null,
    };
  }
  const url = request.nextUrl;
  return {
    code: url.searchParams.get("code"),
    state: url.searchParams.get("state"),
  };
}

async function handle(
  request: NextRequest,
  providerRaw: string
): Promise<NextResponse> {
  const provider = providerRaw as OAuthProvider;
  const baseUrl = getBaseUrl(request);
  const errorRedirect = (code: string) =>
    NextResponse.redirect(`${baseUrl}/accedi?oauth_error=${encodeURIComponent(code)}`);

  if (!VALID_PROVIDERS.includes(provider)) {
    return errorRedirect("UNKNOWN_PROVIDER");
  }

  // Errore esplicito dal provider (es. user_cancelled_authorize)
  const url = request.nextUrl;
  const providerError = url.searchParams.get("error");
  if (providerError) {
    if (providerError === "access_denied" || providerError === "user_cancelled_authorize") {
      return NextResponse.redirect(`${baseUrl}/accedi?oauth_error=USER_CANCELLED`);
    }
    return errorRedirect(`PROVIDER_ERROR_${providerError.toUpperCase()}`);
  }

  const { code, state } = await readParams(request);
  if (!code || !state) {
    return errorRedirect("MISSING_PARAMS");
  }

  // Verifica state (CSRF) e recupera code_verifier (PKCE)
  const stored = await oauthStatesRepo.findByState(state);
  if (!stored) {
    return errorRedirect("INVALID_STATE");
  }
  // Consumo lo state SUBITO, indipendentemente dal risultato dello scambio.
  await oauthStatesRepo.consumeState(state);

  if (stored.provider !== provider) return errorRedirect("PROVIDER_MISMATCH");
  if (stored.expiresAt < Date.now()) return errorRedirect("STATE_EXPIRED");

  const redirectUri = `${baseUrl}/api/auth/oauth/${provider}/callback`;

  let userInfo;
  try {
    userInfo = await exchangeCode(provider, {
      code,
      codeVerifier: stored.codeVerifier,
      redirectUri,
    });
  } catch (e) {
    console.error(`[oauth/${provider}/callback] exchangeCode failed`, e);
    return errorRedirect("EXCHANGE_FAILED");
  }

  const rememberMe = Boolean(stored.rememberMe);
  let result;
  try {
    result = await oauthLogin(
      {
        provider,
        providerAccountId: userInfo.sub,
        email: userInfo.email,
        emailVerified: userInfo.emailVerified,
        name: userInfo.name,
      },
      { rememberMe }
    );
  } catch (e) {
    if (e instanceof AuthError) {
      // Mappiamo gli errori noti in codici stringa per la UI.
      const map: Record<string, string> = {
        [AuthErrorCode.OAUTH_LINK_NEEDS_VERIFICATION]: "EMAIL_NOT_VERIFIED",
        [AuthErrorCode.OAUTH_PROVIDER_EMAIL_UNVERIFIED]: "PROVIDER_EMAIL_UNVERIFIED",
        [AuthErrorCode.INVALID_CREDENTIALS]: "ACCOUNT_DISABLED",
        [AuthErrorCode.VALIDATION_ERROR]: "VALIDATION_ERROR",
      };
      return errorRedirect(map[e.code] || "OAUTH_LOGIN_FAILED");
    }
    console.error(`[oauth/${provider}/callback] oauthLogin failed`, e);
    return errorRedirect("OAUTH_LOGIN_FAILED");
  }

  // 2FA richiesto: per ora rimando a /accedi indicando il challengeId.
  // (TODO: pagina dedicata che accetti challengeId in URL e mostri solo lo step 2FA.)
  if ("twoFactorRequired" in result && result.twoFactorRequired) {
    return NextResponse.redirect(
      `${baseUrl}/accedi?oauth_2fa=${encodeURIComponent(result.challengeId)}`
    );
  }

  // Record login history (best-effort, non blocca redirect)
  const ctx = readContext(request);
  const methodMap = {
    google: "oauth_google",
    apple: "oauth_apple",
    microsoft: "oauth_microsoft",
  } as const;
  await recordLogin(result.user.id, methodMap[provider], { ...ctx, success: true });

  const redirectTo =
    stored.redirectTo && stored.redirectTo.startsWith("/")
      ? stored.redirectTo
      : result.redirectTo || "/app";

  const response = NextResponse.redirect(`${baseUrl}${redirectTo}`);
  response.cookies.set(getCookieName(), result.sessionToken, getCookieOptions({ rememberMe }));
  return response;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  return handle(request, provider);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  return handle(request, provider);
}
