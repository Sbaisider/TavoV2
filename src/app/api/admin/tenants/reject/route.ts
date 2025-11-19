// src/app/api/admin/tenants/reject/route.ts
import { NextResponse } from "next/server";
import { Pool } from "pg";
import { sendMail } from "@/lib/mail";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const tenantId = String(body?.tenantId || "").trim();
  const reason = String(body?.reason || "").trim();

  if (!tenantId) return NextResponse.json({ ok: false, error: "MISSING" }, { status: 400 });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await client.query(
      `UPDATE tenants
       SET status='rejected'
       WHERE id=$1
       RETURNING id, name, contact_email`,
      [tenantId]
    );
    if (r.rows.length === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
    }
    const t = r.rows[0];
    await client.query("COMMIT");

    // mail rifiuto
    try {
      await sendMail({
        to: t.contact_email,
        subject: `[Tavò] ${t.name} non approvata`,
        html: `
          <h2>Richiesta non approvata</h2>
          <p>${reason ? `Motivo: ${reason}` : "La richiesta non soddisfa i requisiti."}</p>
          <p>Per supporto: info@tavoclub.it</p>
        `,
      });
    } catch (e) {
      console.warn("MAIL tenant reject failed:", e);
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    await client.query("ROLLBACK");
    console.error("ADMIN TENANTS REJECT ERROR:", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  } finally {
    client.release();
  }
}
