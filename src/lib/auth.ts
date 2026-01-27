// src/lib/auth.ts
import { jwtVerify, SignJWT } from "jose";
import { config } from "@/config";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "tavo_session";

export const SECRET = new TextEncoder().encode(config.jwtSecret);

// Tipo unificato per la sessione - SOLO campi standard, niente alias
export type Session = {
  id: string; // userId
  username: string;
  isPlatformAdmin: boolean;
  tid?: string; // tenantId selezionato
  roles?: string[]; // ruoli per il tenant selezionato
};

export type SessionUser = Session; // Mantenuto per retrocompatibilità

export async function decodeSessionToken(
  token: string
): Promise<Session | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET);
    const id = payload.sub;
    const username = (payload as any).username;
    const isPlatformAdmin = !!(payload as any).isPlatformAdmin;
    const tid = (payload as any).tid;
    const roles = (payload as any).roles;

    if (!id || typeof id !== "string" || typeof username !== "string") {
      return null;
    }

    // Restituisce tipo unificato - SOLO campi standard
    return {
      id,
      username,
      isPlatformAdmin,
      tid: typeof tid === "string" ? tid : undefined,
      roles: Array.isArray(roles) ? roles : undefined,
    };
  } catch {
    return null;
  }
}

export async function createSessionToken(input: {
  id: string;
  username: string;
  isPlatformAdmin: boolean;
}) {
  return new SignJWT({
    sub: input.id,
    username: input.username,
    isPlatformAdmin: input.isPlatformAdmin,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(SECRET);
}

export async function readSession(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  
  if (!token) return null;
  
  // Riutilizza decodeSessionToken per garantire coerenza
  return await decodeSessionToken(token);
}

export async function createToken(payload: {
  id: string;
  username: string;
  isPlatformAdmin: boolean;
  tid?: string;
  roles?: string[];
}): Promise<string> {
  if (!payload.id || !payload.username) {
    throw new Error("Missing required fields for token creation: id and username");
  }
  
  const jwtPayload: any = {
    sub: payload.id,
    username: payload.username,
    isPlatformAdmin: payload.isPlatformAdmin,
  };
  
  if (payload.tid) {
    jwtPayload.tid = payload.tid;
  }
  if (payload.roles && payload.roles.length > 0) {
    jwtPayload.roles = payload.roles;
  }
  
  return new SignJWT(jwtPayload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(SECRET);
}

export async function setSessionCookie(token: string): Promise<void> {
  const jar = await cookies();
  
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 giorni
  });
}
