// src/app/api/admin/events/route.ts
/*
TEST MANUALE:
1. POST /api/admin/events -> crea evento (solo platform admin)
*/
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { events } from "@/db/schema";
import { z } from "zod";

// Helper per verificare platform admin
async function requirePlatformAdmin() {
  const session = await readSession();
  if (!session || !session.isPlatformAdmin) {
    throw new Error("UNAUTHORIZED");
  }
  return session;
}

const CreateEventSchema = z.object({
  tenantId: z.string().uuid(),
  name: z.string().min(1),
  date: z.string().datetime(), // ISO 8601
  notes: z.string().optional(),
  status: z.enum(["draft", "published"]).optional(),
});

export async function POST(req: Request) {
  try {
    await requirePlatformAdmin();

    const body = await req.json().catch(() => ({}));
    const validation = CreateEventSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { ok: false, error: "VALIDATION_ERROR", message: "Parametri non validi" },
        { status: 400 }
      );
    }

    const { tenantId, name, date, notes, status } = validation.data;

    // Status default: 'draft'
    const eventStatus = status || "draft";

    const [newEvent] = await db
      .insert(events)
      .values({
        tenantId,
        name,
        title: name, // Usa name come title per compatibilità
        date: new Date(date),
        notes: notes || null,
        status: eventStatus,
      })
      .returning();

    return NextResponse.json({
      ok: true,
      data: {
        id: newEvent.id,
        tenantId: newEvent.tenantId,
        name: newEvent.name,
        date: newEvent.date.toISOString(),
        notes: newEvent.notes,
        status: newEvent.status,
      },
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
    }
    console.error("ADMIN EVENTS CREATE ERROR:", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
