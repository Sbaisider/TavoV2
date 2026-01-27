// src/app/api/admin/tenants/[tenantId]/events/route.ts
/*
TEST MANUALE:
1. GET /api/admin/tenants/<tenantId>/events -> lista eventi del tenant (solo platform admin)
*/
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { events } from "@/db/schema";
import { eq } from "drizzle-orm";

// Helper per verificare platform admin
async function requirePlatformAdmin() {
  const session = await readSession();
  if (!session || !session.isPlatformAdmin) {
    throw new Error("UNAUTHORIZED");
  }
  return session;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ tenantId: string }> }
) {
  try {
    await requirePlatformAdmin();

    const { tenantId } = await params;

    const tenantEvents = await db
      .select({
        id: events.id,
        tenantId: events.tenantId,
        name: events.name,
        date: events.date,
        status: events.status,
        notes: events.notes,
      })
      .from(events)
      .where(eq(events.tenantId, tenantId))
      .orderBy(events.date);

    return NextResponse.json({
      ok: true,
      data: tenantEvents.map((e) => ({
        id: e.id,
        tenantId: e.tenantId,
        name: e.name,
        date: e.date.toISOString(),
        status: e.status,
        notes: e.notes,
      })),
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
    }
    console.error("ADMIN TENANTS EVENTS LIST ERROR:", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
