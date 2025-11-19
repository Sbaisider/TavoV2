// src/app/api/admin/tenants/approve/route.ts
import { NextResponse } from "next/server";
import { Pool } from "pg";
import { sendMail } from "@/lib/mail";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export async function POST(req: Request) {
  const client = await pool.connect();
  try {
    const body = await req.json().catch(() => ({}));
    const tenantId = String(body?.tenantId || "");

    if (!tenantId) {
      return NextResponse.json({ ok: false, error: "MISSING_TENANT_ID" }, { status: 400 });
    }

    await client.query("BEGIN");

    const upd = await client.query(
      `UPDATE tenants
         SET status = 'approved', approved_at = NOW()
       WHERE id = $1
       RETURNING id, name, contact_email, owner_user_id`,
      [tenantId]
    );
    if (upd.rowCount === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
    }
    const t = upd.rows[0];

    // Verifica email dell'owner
    await client.query(
      `UPDATE users SET email_verified_at = NOW()
       WHERE id = $1`,
      [t.owner_user_id]
    );

    await client.query("COMMIT");

    // Mail all'owner
    try {
      if (t.contact_email) {
        await sendMail({
          to: t.contact_email,
          subject: `[Tavò] ${t.name} approvata`,
          html: `
            <h2>La tua discoteca è stata approvata</h2>
            <p>Ora puoi accedere alla console Tavò, creare serate e gestire staff.</p>
            <p><b>Accedi:</b> /console/login</p>
          `
        });
      }
    } catch (e) {
      console.warn("MAIL tenant approve failed:", e);
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    await client.query("ROLLBACK");
    console.error(e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  } finally {
    client.release();
  }
}
