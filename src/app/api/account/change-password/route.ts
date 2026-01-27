import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSessionToken } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";

function validateNewPassword(pwd: string): string | null {
  if (pwd.length < 8) {
    return "La password deve avere almeno 8 caratteri.";
  }
  if (!/[A-Za-z]/.test(pwd) || !/[0-9]/.test(pwd)) {
    return "La password deve contenere almeno una lettera e un numero.";
  }
  return null;
}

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

  const currentPassword = String(body?.currentPassword || "");
  const newPassword = String(body?.newPassword || "");
  const confirmPassword = String(body?.confirmPassword || "");

  if (!currentPassword || !newPassword || !confirmPassword) {
    return NextResponse.json(
      { ok: false, error: "MISSING_FIELDS" },
      { status: 400 }
    );
  }

  if (newPassword !== confirmPassword) {
    return NextResponse.json(
      { ok: false, error: "PASSWORD_MISMATCH" },
      { status: 400 }
    );
  }

  const pwdError = validateNewPassword(newPassword);
  if (pwdError) {
    return NextResponse.json(
      { ok: false, error: "WEAK_PASSWORD", message: pwdError },
      { status: 400 }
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

  const ok = await bcrypt.compare(currentPassword, u.passwordHash);
  if (!ok) {
    return NextResponse.json(
      { ok: false, error: "INVALID_CURRENT_PASSWORD" },
      { status: 401 }
    );
  }

  const newHash = await bcrypt.hash(newPassword, 10);

  await db
    .update(users)
    .set({ passwordHash: newHash })
    .where(eq(users.id, u.id));

  return NextResponse.json({ ok: true });
}
