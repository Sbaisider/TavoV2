// src/app/api/me/profile/route.ts
/*
TEST MANUALE:
1. GET /api/me/profile -> ritorna { profile: { city } } se loggato
2. PATCH /api/me/profile { city: "Milano" } -> aggiorna city
3. PATCH /api/me/profile { city: null } -> rimuove city
*/
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { decodeSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { z } from "zod";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const PatchBodySchema = z.object({
  city: z.string().min(2).max(60).nullable().optional(),
});

export async function GET() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;

  if (!token) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  const user = await decodeSessionToken(token);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  try {
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT city FROM users WHERE id = $1 LIMIT 1`,
        [user.id]
      );

      const city = result.rows[0]?.city || null;

      return NextResponse.json({
        ok: true,
        data: {
          profile: {
            city,
          },
        },
      });
    } finally {
      client.release();
    }
  } catch (e: any) {
    console.error("API error /api/me/profile GET:", e);
    return NextResponse.json(
      { ok: false, error: "SERVER_ERROR" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;

  if (!token) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  const user = await decodeSessionToken(token);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const validation = PatchBodySchema.safeParse(body);

    if (!validation.success) {
      const firstError = validation.error.errors[0];
      const message = firstError
        ? `${firstError.path.join(".")}: ${firstError.message}`
        : "Parametri non validi";
      return NextResponse.json(
        { ok: false, error: "VALIDATION_ERROR", message },
        { status: 400 }
      );
    }

    const { city } = validation.data;

    const client = await pool.connect();
    try {
      await client.query(
        `UPDATE users SET city = $1 WHERE id = $2`,
        [city || null, user.id]
      );

      return NextResponse.json({
        ok: true,
        data: {
          profile: {
            city: city || null,
          },
        },
      });
    } finally {
      client.release();
    }
  } catch (e: any) {
    console.error("API error /api/me/profile PATCH:", e);
    return NextResponse.json(
      { ok: false, error: "SERVER_ERROR" },
      { status: 500 }
    );
  }
}
