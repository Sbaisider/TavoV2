// src/app/api/tenants/my/route.ts
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { decodeSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { db } from "@/lib/db";
import { tenants, userTenants } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function GET() {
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

  const userId = sessionUser.id;

  // 1) tenant dove sei esplicitamente collegato (userTenants)
  const viaMemberships = await db
    .select({
      id: tenants.id,
      name: tenants.name,
    })
    .from(userTenants)
    .innerJoin(tenants, eq(userTenants.tenantId, tenants.id))
    .where(eq(userTenants.userId, userId));

  if (viaMemberships.length > 0) {
    return NextResponse.json({ ok: true, tenants: viaMemberships });
  }

  // 2) fallback: tenant dove sei owner diretto (per compatibilità)
  const viaOwner = await db
    .select({
      id: tenants.id,
      name: tenants.name,
    })
    .from(tenants)
    .where(eq(tenants.ownerUserId, userId));

  return NextResponse.json({ ok: true, tenants: viaOwner });
}
