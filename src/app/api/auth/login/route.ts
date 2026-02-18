import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { SignJWT } from "jose";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { or, sql } from "drizzle-orm";
import { SESSION_COOKIE, SECRET } from "@/lib/auth";

const loginBodySchema = z
  .object({
    usernameOrEmail: z.string().optional(),
    username: z.string().optional(),
    email: z.string().optional(),
    password: z.string().min(1),
  })
  .strict();

// helper per risposte di errore
function fail(error: string, status = 400, extra?: Record<string, unknown>) {
  const res = NextResponse.json(
    { ok: false, error, ...(extra || {}) },
    { status }
  );
  return res;
}

// rate limit banale in memoria per IP (solo dev)
const attempts = new Map<string, { count: number; ts: number }>();
const WINDOW_MS = 15_000; // 15 secondi
const MAX_ATTEMPTS = 10;

function checkRateLimit(ip: string) {
  const now = Date.now();
  const cur = attempts.get(ip);

  if (!cur) {
    attempts.set(ip, { count: 1, ts: now });
    return null;
  }

  if (now - cur.ts > WINDOW_MS) {
    attempts.set(ip, { count: 1, ts: now });
    return null;
  }

  cur.count++;
  if (cur.count > MAX_ATTEMPTS) {
    return { retryAfter: Math.ceil((cur.ts + WINDOW_MS - now) / 1000) };
  }

  return null;
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("INVALID_BODY", 400);
  }

  const parsed = loginBodySchema.safeParse(body);
  if (!parsed.success) {
    return fail("INVALID_BODY", 400);
  }

  const { usernameOrEmail, username, email, password } = parsed.data;
  const identifier = [usernameOrEmail, username, email]
    .find((s) => typeof s === "string" && s.trim() !== "")
    ?.trim()
    .toLowerCase() ?? "";
  if (!identifier || !password) {
    return fail("MISSING_CREDENTIALS", 400);
  }
  const rawUser = identifier;

  // rate limit molto basico per IP
  const forwardedFor = req.headers.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim() || "local";
  const rl = checkRateLimit(ip);
  if (rl) {
    return fail("TOO_MANY_ATTEMPTS", 429, { retryAfter: rl.retryAfter });
  }

  // ---------- QUERY UTENTE (identifier can be username or email) ----------
  const [u] = await db
    .select()
    .from(users)
    .where(
      or(
        sql`lower(${users.username}) = ${rawUser}`,
        sql`lower(${users.email}) = ${rawUser}`
      )
    )
    .limit(1);

  if (!u) {
    return fail("INVALID_LOGIN", 401);
  }

  // ---------- VERIFICA PASSWORD ----------
  const okPw = await bcrypt.compare(password, u.passwordHash);
  if (!okPw) {
    return fail("INVALID_LOGIN", 401);
  }

  // ---------- EMAIL NON VERIFICATA ----------
  if (!u.emailVerifiedAt && !u.isPlatformAdmin) {
    return fail("EMAIL_NOT_VERIFIED", 403, { email: u.email });
  }

  // ---------- 2FA ATTIVO: token temporaneo, niente cookie ----------
  if (u.twoFactorEnabled) {
    const twofaToken = await new SignJWT({
      sub: u.id,
      username: u.username,
      type: "2fa",
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(SECRET);

    const res = NextResponse.json({
      ok: true,
      need2FA: true,
      twofaToken,
    });
    return res;
  }

  // ---------- LOGIN NORMALE: CREA SESSIONE ----------
  const sessionJwt = await new SignJWT({
    sub: u.id,
    username: u.username,
    isPlatformAdmin: u.isPlatformAdmin === true,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(SECRET);

  const res = NextResponse.json({
    ok: true,
    user: {
      id: u.id,
      email: u.email,
      username: u.username,
      isPlatformAdmin: u.isPlatformAdmin === true,
      twoFactorEnabled: u.twoFactorEnabled,
    },
  });

  // QUI finalmente settiamo il cookie sulla response
  // Usa SESSION_COOKIE da auth.ts per uniformità
  res.cookies.set(SESSION_COOKIE, sessionJwt, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7, // 7 giorni
  });

  return res;
}
