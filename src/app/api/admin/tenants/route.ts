// src/app/api/admin/tenants/route.ts
import { NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const status = url.searchParams.get("status"); // "pending" | "approved" | "rejected" | null

    const client = await pool.connect();
    try {
      let q = `
        SELECT id, name, slug, vat_number, address, city, zip,
               contact_name, contact_email, contact_phone,
               owner_user_id, status, created_at, approved_at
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
  } catch (e) {
    console.error("ADMIN TENANTS LIST ERROR:", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
