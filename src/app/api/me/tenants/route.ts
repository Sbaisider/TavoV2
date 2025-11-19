// src/app/api/me/tenants/route.ts
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { tenants, userTenants } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function GET() {
  const s = await readSession();
  if (!s) return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });

  try {
    const rows = await db
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        createdAt: tenants.createdAt,
      })
      .from(userTenants)
      .innerJoin(tenants, eq(userTenants.tenantId, tenants.id))
      .where(eq(userTenants.userId, s.uid));

    return NextResponse.json({ ok: true, items: rows });
  } catch (e) {
    console.error("[ME/TENANTS] error", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
