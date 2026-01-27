import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { tenants, userTenants } from "@/db/schema";
import { eq } from "drizzle-orm";

export const GET = async () => {
  const s = await readSession();
  if (!s) return NextResponse.json({ ok: true, data: [] });

  let rows;
  if (s.isPlatformAdmin) {
    rows = await db.select({ id: tenants.id, name: tenants.name, slug: tenants.slug })
      .from(tenants)
      .orderBy(tenants.name);
  } else {
    rows = await db.select({ id: tenants.id, name: tenants.name, slug: tenants.slug })
      .from(userTenants)
      .leftJoin(tenants, eq(userTenants.tenantId, tenants.id))
      .where(eq(userTenants.userId, s.id));
  }
  return NextResponse.json({ ok: true, data: rows ?? [] });
};
