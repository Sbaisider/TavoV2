import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, emailTokens } from "@/db/schema";
import { and, eq, isNull, gt } from "drizzle-orm";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token");
  if (!token) return NextResponse.json({ ok: false, error: "MISSING_TOKEN" }, { status: 400 });

  try {
    const now = new Date();
    const rows = await db.select({
      id: emailTokens.id,
      userId: emailTokens.userId,
      type: emailTokens.type,
      expiresAt: emailTokens.expiresAt,
      usedAt: emailTokens.usedAt,
    })
      .from(emailTokens)
      .where(and(
        eq(emailTokens.token, token),
        eq(emailTokens.type, "verify"),
        gt(emailTokens.expiresAt, now),
        isNull(emailTokens.usedAt),
      ))
      .limit(1);

    if (rows.length === 0) {
      return NextResponse.json({ ok: false, error: "TOKEN_INVALID" }, { status: 400 });
    }

    const t = rows[0];

    // marca token usato + set email_verified_at
    await db.transaction(async (trx) => {
      await trx.update(users)
        .set({ emailVerifiedAt: new Date() })
        .where(eq(users.id, t.userId));

      await trx.update(emailTokens)
        .set({ usedAt: new Date() })
        .where(eq(emailTokens.id, t.id));
    });

    // redirect al login con flag
    const base = process.env.APP_BASE_URL || "http://localhost:3000";
    return NextResponse.redirect(`${base}/console/login?verified=1`);
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "ERROR" }, { status: 500 });
  }
}
