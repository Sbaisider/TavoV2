import { NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export async function GET() {
  const client = await pool.connect();
  try {
    const { rows } = await client.query(`SELECT id, name, slug, vat_number, contact_email, created_at, owner_user_id FROM tenants WHERE status='pending' ORDER BY created_at ASC`);
    return NextResponse.json({ ok: true, tenants: rows });
  } finally { client.release(); }
}
