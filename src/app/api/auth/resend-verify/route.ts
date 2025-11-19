// app/api/auth/resend-verify/route.ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, emailTokens } from "@/db/schema";
import { eq } from "drizzle-orm";
import crypto from "crypto";
import { sendMail } from "@/lib/mail";

export async function POST(req: Request) {
  try {
    const { email } = await req.json();
    if (!email) {
      return NextResponse.json({ ok: false, error: "MISSING_EMAIL" }, { status: 400 });
    }

    const u = (await db.select().from(users).where(eq(users.email, email)).limit(1))[0];

    // Non riveliamo nulla: OK anche se non esiste
    if (!u) return NextResponse.json({ ok: true });

    // già verificato? OK idempotente
    if (u.emailVerifiedAt) return NextResponse.json({ ok: true });

    // crea token di verifica
    const token = crypto.randomBytes(24).toString("hex");
    const expires = new Date(Date.now() + 1000 * 60 * 60 * 24); // 24 ore

    await db.insert(emailTokens).values({
      userId: u.id,
      token,
      type: "verify",
      expiresAt: expires,
    });

    const base = process.env.APP_BASE_URL || "http://localhost:3000";
    const link = `${base}/api/auth/verify?token=${token}`;

    await sendMail({
      to: u.email,
      subject: "Conferma il tuo account Tavò",
      html: `<p>Conferma il tuo account cliccando qui:</p><p><a href="${link}">${link}</a></p>`,
      text: `Conferma il tuo account: ${link}`,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
