// src/app/api/admin/events/[eventId]/publish/route.ts
/*
TEST MANUALE:
1. POST /api/admin/events/<eventId>/publish -> pubblica evento (solo platform admin)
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

export async function POST(
  req: Request,
  { params }: { params: Promise<{ eventId: string }> }
) {
  try {
    await requirePlatformAdmin();

    const { eventId } = await params;
    const body = await req.json().catch(() => ({}));
    const action = body.action || "publish"; // "publish" | "unpublish"

    // Verifica evento esiste
    const existing = await db
      .select()
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1);

    if (existing.length === 0) {
      return NextResponse.json(
        { ok: false, error: "NOT_FOUND", message: "Evento non trovato" },
        { status: 404 }
      );
    }

    // Aggiorna status
    const newStatus = action === "publish" ? "published" : "draft";

    await db
      .update(events)
      .set({ status: newStatus })
      .where(eq(events.id, eventId));

    return NextResponse.json({
      ok: true,
      data: {
        id: eventId,
        status: newStatus,
      },
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
    }
    console.error("ADMIN EVENTS PUBLISH ERROR:", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
