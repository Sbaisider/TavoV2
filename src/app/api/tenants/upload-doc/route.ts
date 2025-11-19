// src/app/api/tenants/upload-doc/route.ts
import { NextResponse } from "next/server";
import { Pool } from "pg";
import { writeFile, mkdir } from "fs/promises";
import { randomUUID } from "crypto";
import path from "path";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export const runtime = "nodejs"; // assicura accesso al fs

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const tenantId = String(form.get("tenantId") || "");
    const file = form.get("file") as File | null;

    if (!tenantId || !file) {
      return NextResponse.json({ ok: false, error: "MISSING" }, { status: 400 });
    }

    // salva su disco (public/uploads/tenants/<tenantId>/filename-uuid.ext)
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const ext = path.extname(file.name) || "";
    const base = path.basename(file.name, ext);
    const safeBase = base.replace(/[^a-z0-9-_]/gi, "_").toLowerCase();
    const finalName = `${safeBase}-${randomUUID()}${ext}`;
    const destDir = path.join(process.cwd(), "public", "uploads", "tenants", tenantId);
    await mkdir(destDir, { recursive: true });
    const destPath = path.join(destDir, finalName);
    await writeFile(destPath, buffer);

    const publicUrl = `/uploads/tenants/${tenantId}/${finalName}`;

    // aggiorna jsonb docs
    const client = await pool.connect();
    try {
      await client.query(
        `UPDATE tenants
         SET docs = COALESCE(docs, '{}'::jsonb) || jsonb_build_object('files',
                   COALESCE((docs->'files')::jsonb, '[]'::jsonb) || to_jsonb($2::text))
         WHERE id = $1`,
        [tenantId, publicUrl]
      );
    } finally {
      client.release();
    }

    return NextResponse.json({ ok: true, url: publicUrl });
  } catch (e) {
    console.error("UPLOAD DOC ERROR:", e);
    return NextResponse.json({ ok: false, error: "SERVER_ERROR" }, { status: 500 });
  }
}
