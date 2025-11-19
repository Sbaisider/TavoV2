import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, emailTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import { hashPassword } from "@/lib/hash";
import { randomToken } from "@/lib/tokens";
import { sendMail } from "@/lib/mail";

export async function POST(req: Request) {
  try {
    const { email, username, password } = await req.json() as {
      email?: string; username?: string; password?: string;
    };

    if (!email || !username || !password) {
      return NextResponse.json({ ok: false, error: "MISSING_FIELD" }, { status: 400 });
    }

    const uname = username.trim().toLowerCase();
    if (uname.length < 3) return NextResponse.json({ ok: false, error: "USERNAME_SHORT" }, { status: 400 });
    if (password.length < 8) return NextResponse.json({ ok: false, error: "PASSWORD_SHORT" }, { status: 400 });

    // Unicità
    const [emailExists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (emailExists) return NextResponse.json({ ok: false, error: "EMAIL_TAKEN" }, { status: 409 });

    const [userExists] = await db.select({ id: users.id }).from(users).where(eq(users.username, uname)).limit(1);
    if (userExists) return NextResponse.json({ ok: false, error: "USERNAME_TAKEN" }, { status: 409 });

    // Crea user
    const password_hash = await hashPassword(password);
    const [u] = await db.insert(users).values({
      email, username: uname, passwordHash: password_hash,
    }).returning({ id: users.id });

    // Crea token verify
    const token = randomToken(24);
    const expires = new Date(Date.now() + 1000 * 60 * 60 * 24); // 24h
    await db.insert(emailTokens).values({
      userId: u.id, token, type: "verify", expiresAt: expires,
    });

    const base = process.env.APP_BASE_URL || "http://localhost:3000";
    const link = `${base}/api/auth/verify?token=${encodeURIComponent(token)}`;
    await sendMail({
      to: email,
      subject: "Conferma il tuo account Tavò",
      html: `<p>Benvenuto! Clicca per confermare:</p><p><a href="${link}">${link}</a></p>`,
      text: `Conferma account: ${link}`,
    });

    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "ERROR" }, { status: 500 });
  }
}
