import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSessionToken } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { verifyTOTPCode } from "@/lib/twofa";

export async function POST(req: NextRequest) {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;

  if (!token) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  const sessionUser = await decodeSessionToken(token);
  if (!sessionUser) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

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
  if (!code) {
    return NextResponse.json(
      { ok: false, error: "MISSING_CODE" },
      { status: 400 }
    );
  }

  const [u] = await db
    .select()
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .limit(1);

  if (!u || !u.twoFactorSecret) {
    return NextResponse.json(
      { ok: false, error: "NO_2FA_PENDING" },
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

  await db
    .update(users)
    .set({
      twoFactorEnabled: true,
    })
    .where(eq(users.id, u.id));

  return NextResponse.json({ ok: true });
}
