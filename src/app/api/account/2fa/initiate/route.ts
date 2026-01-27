import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSessionToken } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { generateTOTPSecret, generateOTPAuthUrl } from "@/lib/twofa";

export async function POST(_req: NextRequest) {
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

  const [u] = await db
    .select()
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .limit(1);

  if (!u) {
    return NextResponse.json(
      { ok: false, error: "USER_NOT_FOUND" },
      { status: 404 }
    );
  }

  const secret = generateTOTPSecret();
  const otpauthUrl = generateOTPAuthUrl({
    secret,
    email: u.email,
  });

  // non abilitiamo ancora 2FA, salviamo solo il segreto
  await db
    .update(users)
    .set({
      twoFactorSecret: secret,
      twoFactorEnabled: false,
    })
    .where(eq(users.id, u.id));

  return NextResponse.json({
    ok: true,
    secret,
    otpauthUrl,
  });
}
