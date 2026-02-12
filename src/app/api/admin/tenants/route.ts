// src/app/api/admin/tenants/route.ts
/*
TEST MANUALE:
1. GET /api/admin/tenants -> lista tenant (solo platform admin)
2. POST /api/admin/tenants -> crea tenant (solo platform admin)
*/
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { tenants } from "@/db/schema";
import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { z } from "zod";
import slugify from "slugify";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Helper per verificare platform admin
async function requirePlatformAdmin() {
  const session = await readSession();
  if (!session || !session.isPlatformAdmin) {
    throw new Error("UNAUTHORIZED");
  }
  return session;
}

export async function GET(req: Request) {
  try {
    await requirePlatformAdmin();

    const url = new URL(req.url);
    const status = url.searchParams.get("status"); // "pending" | "approved" | "rejected" | null

    const client = await pool.connect();
    try {
      // Alcune installazioni/DB non hanno ancora la colonna `tenants.city`.
      // Se la includiamo nella SELECT e non esiste, Postgres lancia 42703.
      // Quindi la includiamo solo se presente.
      const cityExistsRes = await client.query(
        `SELECT 1
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'tenants'
           AND column_name = 'city'
         LIMIT 1`
      );
      const citySelect = (cityExistsRes.rowCount ?? 0) > 0 ? "city" : "NULL::text as city";

      let q = `
        SELECT id, name, slug, ${citySelect}, status, created_at
        FROM tenants
      `;
      const params: any[] = [];
      if (status) {
        q += ` WHERE status = $1 ORDER BY created_at DESC`;
        params.push(status);
      } else {
        q += ` ORDER BY created_at DESC`;
      }

      const r = await client.query(q, params);
      return NextResponse.json({ ok: true, data: r.rows });
    } finally {
      client.release();
    }
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
    }
    console.error("ADMIN TENANTS LIST ERROR:", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}

const CreateTenantSchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1).optional(),
  city: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    await requirePlatformAdmin();

    const body = await req.json().catch(() => ({}));
    const validation = CreateTenantSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { ok: false, error: "VALIDATION_ERROR", message: "Parametri non validi" },
        { status: 400 }
      );
    }

    const { name, slug: providedSlug, city } = validation.data;

    // Genera slug se non fornito
    const slug = providedSlug || slugify(name, { lower: true, strict: true });

    // Verifica slug unico
    const existing = await db
      .select()
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json(
        { ok: false, error: "DUPLICATE_SLUG", message: "Slug già esistente" },
        { status: 400 }
      );
    }

    // Status: 'approved' in dev, 'pending' in production
    const status = process.env.NODE_ENV === "development" ? "approved" : "pending";

    const [newTenant] = await db
      .insert(tenants)
      .values({
        name,
        slug,
        status,
      })
      .returning();

    // Aggiorna city se fornita e campo esiste
    if (city) {
      const client = await pool.connect();
      try {
        await client.query(`UPDATE tenants SET city = $1 WHERE id = $2`, [city, newTenant.id]);
      } catch (e) {
        // Campo city potrebbe non esistere, ignora
      } finally {
        client.release();
      }
    }

    return NextResponse.json({
      ok: true,
      data: {
        id: newTenant.id,
        name: newTenant.name,
        slug: newTenant.slug,
        status: newTenant.status,
        city: city || null,
      },
    });
  } catch (e: unknown) {
    if (e instanceof Error && e.message === "UNAUTHORIZED") {
      return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
    }
    console.error("ADMIN TENANTS CREATE ERROR:", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
