import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";
import { db } from "@/lib/db";
import { userTenants } from "@/db/schema";
import { and, eq } from "drizzle-orm";

const SECRET = new TextEncoder().encode(process.env.JWT_SECRET || "dev-secret");
const COOKIE = "tavo_session";
const TID_COOKIE = "tavo_tid";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const tid = String(body?.tenantId || "");

  if (!tid) return NextResponse.json({ ok: false, error: "MISSING_TENANT" }, { status: 400 });

  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });

  let userId: string | null = null;
  try {
    const { payload } = await jwtVerify(token, SECRET);
    userId = String(payload.sub || "");
  } catch {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  // verifica appartenenza
  const rel = await db
    .select({ userId: userTenants.userId })
    .from(userTenants)
    .where(and(eq(userTenants.userId, userId!), eq(userTenants.tenantId, tid)))
    .limit(1);

  if (!rel[0]) return NextResponse.json({ ok: false, error: "FORBIDDEN_TENANT" }, { status: 403 });

  // set cookie tenant selezionato (7 giorni)
  jar.set(TID_COOKIE, tid, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7
  });

  return NextResponse.json({ ok: true });
}
