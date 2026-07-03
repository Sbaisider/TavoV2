/**
 * GET /api/auth/oauth/:provider/start
 *
 * Avvia il flusso OAuth: genera state CSRF + PKCE, salva in DB e redirige al
 * provider. Provider valido: "google" | "apple" | "microsoft".
 *
 * Query params (opzionali):
 *   - redirect: pagina dove tornare dopo login (default: /app)
 *   - intent:   "login" o "register" (solo per analytics, non cambia la logica)
 */
import { NextRequest, NextResponse } from "next/server";
import * as oauthStatesRepo from "@/repos/oauthStates.repo";
import {
  buildAuthorizeUrl,
  isProviderConfigured,
  type OAuthProvider,
} from "@/lib/oauth/providers";
import { generateCodeChallenge, generateCodeVerifier, generateState } from "@/lib/oauth/pkce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_PROVIDERS: OAuthProvider[] = ["google", "apple", "microsoft"];

function getBaseUrl(req: NextRequest): string {
  return process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;
}

function isValidRedirect(target: string | null): target is string {
  if (!target) return false;
  // Accetta solo path interni (no open redirect): "/app", "/app/admin", ecc.
  return target.startsWith("/") && !target.startsWith("//");
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider: providerRaw } = await params;
  const provider = providerRaw as OAuthProvider;
  const baseUrl = getBaseUrl(request);
  const errorRedirect = (code: string) =>
    NextResponse.redirect(`${baseUrl}/accedi?oauth_error=${encodeURIComponent(code)}`);

  if (!VALID_PROVIDERS.includes(provider)) {
    return errorRedirect("UNKNOWN_PROVIDER");
  }
  if (!isProviderConfigured(provider)) {
    return errorRedirect("PROVIDER_NOT_CONFIGURED");
  }

  const url = request.nextUrl;
  const redirectParam = url.searchParams.get("redirect");
  const intentParam = url.searchParams.get("intent") === "register" ? "register" : "login";
  const redirectTo = isValidRedirect(redirectParam) ? redirectParam : null;
  // "Ricordami" propagato dalla UI: salvato nello state e riletto nel callback
  // per scegliere la durata del cookie di sessione (7gg vs 30gg).
  const rememberMe = url.searchParams.get("rememberMe") === "1";

  // Cleanup opportunistico degli state scaduti (best-effort, non blocca su errore).
  try {
    await oauthStatesRepo.deleteExpired(Date.now());
  } catch {
    /* no-op */
  }

  const state = generateState();
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = generateCodeChallenge(codeVerifier);
  const now = Date.now();

  await oauthStatesRepo.createState({
    state,
    provider,
    codeVerifier,
    redirectTo,
    intent: intentParam,
    rememberMe,
    createdAt: now,
    expiresAt: now + 10 * 60 * 1000, // 10 min
  });

  const redirectUri = `${baseUrl}/api/auth/oauth/${provider}/callback`;

  let authorizeUrl: string;
  try {
    authorizeUrl = buildAuthorizeUrl(provider, { state, codeChallenge, redirectUri });
  } catch (e) {
    console.error(`[oauth/${provider}/start] buildAuthorizeUrl failed`, e);
    return errorRedirect("PROVIDER_NOT_CONFIGURED");
  }

  return NextResponse.redirect(authorizeUrl);
}
