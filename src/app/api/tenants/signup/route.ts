// src/app/api/tenants/signup/route.ts
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { Pool } from "pg";
import slugify from "slugify";
import { sendMail } from "@/lib/mail";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// normalizza P.IVA / VAT
function normalizeVat(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = raw.replace(/\s+/g, "").toUpperCase();
  return v || null;
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as any));

  const tenantName = String(body.tenantName || "").trim();
  const vatNumber = String(body.vatNumber || "").trim();
  const address = String(body.address || "").trim();
  const city = String(body.city || "").trim();
  const zip = String(body.zip || "").trim();
  const contactName = String(body.contactName || "").trim();
  const contactEmail = String(body.contactEmail || "").trim().toLowerCase();
  const contactPhone = String(body.contactPhone || "").trim();

  const ownerUsername = String(body.ownerUsername || "").trim().toLowerCase();
  const ownerEmail = String(body.ownerEmail || "").trim().toLowerCase();
  const ownerPassword = String(body.ownerPassword || "");

  if (
    !tenantName ||
    !vatNumber ||
    !address ||
    !city ||
    !zip ||
    !contactName ||
    !contactEmail ||
    !ownerUsername ||
    !ownerEmail ||
    !ownerPassword
  ) {
    return NextResponse.json(
      { ok: false, error: "MISSING_FIELDS" },
      { status: 400 }
    );
  }

  const vNorm = normalizeVat(vatNumber);
  const slug = slugify(tenantName, { lower: true, strict: true });

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1) Controllo tenant duplicato
    // NB: nel DB attuale `tenants` non ha colonne come vat_number/city/address/zip.
    // Usiamo quindi un controllo duplicati compatibile: name o slug.
    const tenantCheck = await client.query(
      `
      SELECT 1
      FROM tenants
      WHERE lower(name) = lower($1)
         OR lower(slug) = lower($2)
      LIMIT 1
    `,
      [tenantName, slug]
    );

    if ((tenantCheck.rowCount ?? 0) > 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { ok: false, error: "TENANT_EXISTS" },
        { status: 400 }
      );
    }

    // 2) Controllo utente duplicato
    const userCheck = await client.query(
      `
      SELECT 1
      FROM users
      WHERE lower(username) = lower($1)
         OR lower(email) = lower($2)
      LIMIT 1
    `,
      [ownerUsername, ownerEmail]
    );

    // <=== QUI c’era l’errore: TS si lamentava di rowCount "possibly null"
    if ((userCheck.rowCount ?? 0) > 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { ok: false, error: "OWNER_EXISTS" },
        { status: 400 }
      );
    }

    // 3) Crea owner user
    const ownerPasswordHash = await bcrypt.hash(ownerPassword, 10);

    const ownerRes = await client.query<{
      id: string;
    }>(
      `
      INSERT INTO users (
        email,
        username,
        password_hash,
        is_platform_admin,
        created_at,
        email_verified_at
      )
      VALUES ($1, $2, $3, false, NOW(), NOW())
      RETURNING id
    `,
      [ownerEmail, ownerUsername, ownerPasswordHash]
    );

    const ownerId = ownerRes.rows[0]?.id;
    if (!ownerId) {
      throw new Error("OWNER_INSERT_FAILED");
    }

    // 4) Crea tenant
    const tenantRes = await client.query<{
      id: string;
      name: string;
      status: string;
    }>(
      `
      INSERT INTO tenants (
        name,
        slug,
        owner_user_id,
        status,
        options,
        created_at
      )
      VALUES (
        $1, $2, $3, 'pending', $4::jsonb, NOW()
      )
      RETURNING id, name, status
    `,
      [
        tenantName,
        slug,
        ownerId,
        JSON.stringify({
          vatNumber: vNorm,
          address,
          city,
          zip,
          contactName,
          contactEmail,
          contactPhone,
        }),
      ]
    );

    const tenant = tenantRes.rows[0];

    await client.query("COMMIT");

    // 5) Mail dev (log in console)
    const adminList =
      process.env.TAVO_ADMIN_NOTIFY || "tavo.tech.night@gmail.com";

    await sendMail({
      to: adminList,
      subject: `[Tavò] Nuova richiesta tenant: ${tenantName}`,
      html: `
        <h2>Nuova discoteca in attesa di approvazione</h2>
        <p><b>Nome:</b> ${tenantName}<br/>
        <b>VAT:</b> ${vNorm || "-"}<br/>
        <b>Contatto:</b> ${contactEmail}</p>
        <p>Approva dalla console admin → <code>/console/admin</code></p>
      `,
      text: `Nuova discoteca: ${tenantName} (${vNorm || "-"})`,
    });

    return NextResponse.json({
      ok: true,
      tenant,
      message: "Richiesta inviata. Riceverai una mail quando sarà approvata.",
    });
  } catch (e) {
    console.error("TENANT SIGNUP ERROR:", e);
    await client.query("ROLLBACK");
    return NextResponse.json(
      { ok: false, error: "SERVER_ERROR" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
