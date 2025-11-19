import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { sql, or } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";

const COOKIE_NAME = "tavo_session";
const SECRET = new TextEncoder().encode(process.env.JWT_SECRET || "dev-secret");

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({} as any));

    const rawUser = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");

    // 0) Controllo campi mancanti
    if (!rawUser || !password) {
      return NextResponse.json(
        { ok: false, error: "MISSING_CREDENTIALS" },
        { status: 400 }
      );
    }

    // 1) Cerca l'utente per username O email (case-insensitive)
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
      console.log("LOGIN: utente non trovato:", rawUser);
      return NextResponse.json(
        { ok: false, error: "INVALID_LOGIN" },
        { status: 401 }
      );
    }

    // 2) Controlla password
    const ok = await bcrypt.compare(password, u.passwordHash);
    if (!ok) {
      console.log("LOGIN: password sbagliata per:", u.username);
      return NextResponse.json(
        { ok: false, error: "INVALID_LOGIN" },
        { status: 401 }
      );
    }

    // 3) Blocca chi non ha email verificata (tranne l'admin piattaforma)
    if (!u.emailVerifiedAt && !u.isPlatformAdmin) {
      return NextResponse.json(
        {
          ok: false,
          error: "EMAIL_NOT_VERIFIED",
          email: u.email, // adesso u esiste
        },
        { status: 403 }
      );
    }

    // 4) Crea JWT
    const token = await new SignJWT({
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
        username: u.username,
        isPlatformAdmin: u.isPlatformAdmin === true,
      },
    });

    // 5) Setta cookie di sessione
    res.headers.append(
      "Set-Cookie",
      [
        `${COOKIE_NAME}=${token}`,
        "HttpOnly",
        "Path=/",
        "SameSite=Lax",
        process.env.NODE_ENV === "production" ? "Secure" : "",
        `Max-Age=${60 * 60 * 24 * 7}`,
      ]
        .filter(Boolean)
        .join("; ")
    );

    return res;
  } catch (e) {
    console.error("X_LOGIN error:", e);
    return NextResponse.json(
      { ok: false, error: "SERVER_ERROR" },
      { status: 500 }
    );
  }
}
