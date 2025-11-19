import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users } from "@/db/schema"; // tuo schema.ts
import { eq } from "drizzle-orm";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const email = searchParams.get("email");
  const username = searchParams.get("username");

  try {
    if (email) {
      const rows = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      return NextResponse.json({ ok: true, available: rows.length === 0 });
    }
    if (username) {
      const uname = username.toLowerCase();
      const rows = await db.select({ id: users.id }).from(users).where(eq(users.username, uname)).limit(1);
      return NextResponse.json({ ok: true, available: rows.length === 0 });
    }
    return NextResponse.json({ ok: false, error: "MISSING_PARAM" }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "ERROR" }, { status: 500 });
  }
}
