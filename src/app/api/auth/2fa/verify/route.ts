import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { SESSION_COOKIE, createSessionToken, SECRET } from "@/lib/auth";
import { verifyTOTPCode } from "@/lib/twofa";
import { jwtVerify } from "jose";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON" },
      { status: 400 }
    );
  }

  const code = String(body?.code || "").trim();
  const twofaToken = String(body?.twofaToken || "");

  if (!code || !twofaToken) {
    return NextResponse.json(
      { ok: false, error: "MISSING_FIELDS" },
      { status: 400 }
    );
  }

  // decodifica token temporaneo
  let userId: string | null = null;
  try {
    const { payload } = await jwtVerify(twofaToken, SECRET);
    if (payload.stage !== "2fa") {
      return NextResponse.json(
        { ok: false, error: "INVALID_TOKEN" },
        { status: 400 }
      );
    }
    userId = String(payload.sub || "");
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_TOKEN" },
      { status: 400 }
    );
  }

  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "INVALID_TOKEN" },
      { status: 400 }
    );
  }

  const [u] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!u || !u.twoFactorEnabled || !u.twoFactorSecret) {
    return NextResponse.json(
      { ok: false, error: "NO_2FA_ENABLED" },
      { status: 400 }
    );
  }

  const valid = verifyTOTPCode({
    secret: u.twoFactorSecret,
    token: code,
  });

  if (!valid) {
    return NextResponse.json(
      { ok: false, error: "INVALID_CODE" },
      { status: 400 }
    );
  }

  // 2FA OK → creiamo la vera sessione
  const token = await createSessionToken({
    id: u.id,
    username: u.username,
    isPlatformAdmin: u.isPlatformAdmin === true,
  });

  const res = NextResponse.json({
    ok: true,
    user: {
      id: u.id,
      username: u.username,
      isPlatformAdmin: u.isPlatformAdmin === true,
    },
  });

  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return res;
}
