/**
 * Server-only auth: JWT session cookie (tavo_session).
 * Uses AUTH_SECRET (min 32 chars). Cookie: httpOnly, sameSite lax, secure in prod, path /, maxAge 7d.
 */
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import * as jose from "jose";
import type { SessionPayload } from "./session";

const COOKIE_NAME = "tavo_session";
const AUTH_SECRET_ENV = "AUTH_SECRET";
/** Sessione standard. */
const MAX_AGE_DAYS_DEFAULT = 7;
/** Sessione "Ricordami". */
const MAX_AGE_DAYS_REMEMBER = 30;

function getSecret(): Uint8Array {
  const secret = process.env[AUTH_SECRET_ENV];
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(`${AUTH_SECRET_ENV} must be set and at least 32 characters in production.`);
    }
    console.warn(`[auth] ${AUTH_SECRET_ENV} must be set and at least 32 characters. Using fallback in dev only.`);
    return new TextEncoder().encode(
      secret || "tavo-dev-auth-secret-2026-local-only-not-for-production-use",
    );
  }
  return new TextEncoder().encode(secret);
}

export function getCookieName(): string {
  return COOKIE_NAME;
}

export function getCookieOptions(opts?: { rememberMe?: boolean }): {
  httpOnly: boolean;
  sameSite: "lax";
  secure: boolean;
  path: string;
  maxAge: number;
} {
  const days = opts?.rememberMe ? MAX_AGE_DAYS_REMEMBER : MAX_AGE_DAYS_DEFAULT;
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: days * 24 * 60 * 60,
  };
}

export function getClearCookieOptions(): { httpOnly: boolean; sameSite: "lax"; secure: boolean; path: string; maxAge: number } {
  return {
    ...getCookieOptions(),
    maxAge: 0,
  };
}

/**
 * Create a session token for the given payload. Route sets cookie with this value.
 */
export async function createSessionToken(
  payload: Omit<SessionPayload, "exp" | "iat">,
  opts?: { rememberMe?: boolean }
): Promise<string> {
  const secret = getSecret();
  const days = opts?.rememberMe ? MAX_AGE_DAYS_REMEMBER : MAX_AGE_DAYS_DEFAULT;
  return new jose.SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${days}d`)
    .sign(secret);
}

/**
 * Verify token and return payload or null.
 */
export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const secret = getSecret();
    const { payload } = await jose.jwtVerify(token, secret);
    const uid = payload.uid as string;
    const email = payload.email as string;
    const name = payload.name as string;
    const tenantId = payload.tenantId as string;
    const role = payload.role as string;
    const via = payload.via as SessionPayload["via"] | undefined;
    const deviceId = payload.deviceId as string | undefined;
  if (!uid || !email || !tenantId || !role) return null;
  return { uid, userId: uid, email, name: name ?? email, tenantId, role, via, deviceId, exp: payload.exp, iat: payload.iat };
  } catch {
    return null;
  }
}

/**
 * Get session from request (cookie only). Returns null if missing/invalid.
 */
export async function getSessionFromRequest(request: Request): Promise<SessionPayload | null> {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp(`${COOKIE_NAME}=([^;]+)`));
  if (!match?.[1]) return null;
  return verifySessionToken(decodeURIComponent(match[1].trim()));
}

/**
 * Get session from Next.js cookie store (for server components/layouts).
 */
export async function getSessionFromCookies(
  cookieStore: { get: (name: string) => { value: string } | undefined }
): Promise<SessionPayload | null> {
  const cookie = cookieStore.get(COOKIE_NAME);
  if (!cookie?.value) return null;
  return verifySessionToken(decodeURIComponent(cookie.value.trim()));
}

/**
 * Require session in server components/layouts. Redirects to /accedi if unauthenticated.
 * Use in /app layout and any protected server component.
 */
export async function requireSession(): Promise<SessionPayload> {
  const cookieStore = await cookies();
  const session = await getSessionFromCookies(cookieStore);
  if (!session) redirect("/accedi");
  return session;
}

/**
 * Require platform admin session in server components/layouts.
 * Redirects to /accedi if unauthenticated, to /app if not admin.
 * Use in /app/admin layout.
 */
export async function requireAdminSession(): Promise<SessionPayload> {
  const session = await requireSession();
  if (session.role !== "admin") redirect("/app");
  return session;
}

/**
 * Require auth: returns session or null (caller returns 401).
 */
export async function requireAuth(request: Request): Promise<{ session: SessionPayload } | { session: null; status: 401 }> {
  const session = await getSessionFromRequest(request);
  if (!session) return { session: null, status: 401 };
  return { session };
}

/**
 * Require platform admin. Use after requireAuth.
 * Returns 403 if session.role !== "admin".
 */
export function requireAdmin(session: SessionPayload): { allowed: true } | { allowed: false; status: 403 } {
  if (session.role === "admin") return { allowed: true };
  return { allowed: false, status: 403 };
}

/** @deprecated Use createSessionToken + cookie set in route. */
export async function signToken(payload: { userId: string; email: string }): Promise<string> {
  return createSessionToken({
    uid: payload.userId,
    email: payload.email,
    name: payload.email,
    tenantId: "",
    role: "",
  });
}

/** @deprecated Use verifySessionToken. */
export async function verifyToken(token: string): Promise<SessionPayload | null> {
  return verifySessionToken(token);
}

/* ============================================================
 * Device session (kiosk POS) — cookie tavo_device
 * ============================================================ */

const DEVICE_COOKIE_NAME = "tavo_device";
/** Il dispositivo resta abbinato a lungo: si stacca solo con la revoca lato server. */
const DEVICE_MAX_AGE_DAYS = 365;

export type DevicePayload = {
  deviceId: string;
  tenantId: string;
  iat?: number;
  exp?: number;
};

export function getDeviceCookieName(): string {
  return DEVICE_COOKIE_NAME;
}

export function getDeviceCookieOptions(): {
  httpOnly: boolean;
  sameSite: "lax";
  secure: boolean;
  path: string;
  maxAge: number;
} {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DEVICE_MAX_AGE_DAYS * 24 * 60 * 60,
  };
}

export function getClearDeviceCookieOptions(): {
  httpOnly: boolean;
  sameSite: "lax";
  secure: boolean;
  path: string;
  maxAge: number;
} {
  return { ...getDeviceCookieOptions(), maxAge: 0 };
}

/** Firma il token del dispositivo (cookie tavo_device). */
export async function createDeviceToken(payload: { deviceId: string; tenantId: string }): Promise<string> {
  const secret = getSecret();
  return new jose.SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${DEVICE_MAX_AGE_DAYS}d`)
    .sign(secret);
}

export async function verifyDeviceToken(token: string): Promise<DevicePayload | null> {
  try {
    const secret = getSecret();
    const { payload } = await jose.jwtVerify(token, secret);
    const deviceId = payload.deviceId as string;
    const tenantId = payload.tenantId as string;
    if (!deviceId || !tenantId) return null;
    return { deviceId, tenantId, iat: payload.iat, exp: payload.exp };
  } catch {
    return null;
  }
}

/** Estrae il device payload dal cookie della request (route handler). */
export async function getDeviceFromRequest(request: Request): Promise<DevicePayload | null> {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp(`${DEVICE_COOKIE_NAME}=([^;]+)`));
  if (!match?.[1]) return null;
  return verifyDeviceToken(decodeURIComponent(match[1].trim()));
}

/** Estrae il device payload dal cookie store Next.js (server component). */
export async function getDeviceFromCookies(
  cookieStore: { get: (name: string) => { value: string } | undefined }
): Promise<DevicePayload | null> {
  const cookie = cookieStore.get(DEVICE_COOKIE_NAME);
  if (!cookie?.value) return null;
  return verifyDeviceToken(decodeURIComponent(cookie.value.trim()));
}