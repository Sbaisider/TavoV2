// scripts/bootstrap.ts
import "dotenv/config";
import { Pool } from "pg";

const HASH = "$2a$10$Bg0gOOyAtg3SXbQbRJcJRujiobzjnLYo21aQoH1CQQDhSiNnPydmC"; // password in chiaro: Admin123!tavo

function buildAdminUrl(urlStr: string) {
  const u = new URL(urlStr);
  u.pathname = "/postgres";
  return u.toString();
}

async function ensureDatabase(urlStr: string) {
  const target = new URL(urlStr);
  const dbName = target.pathname.replace(/^\//, "");
  if (!dbName) throw new Error("DATABASE_URL senza nome database");

  try {
    const pool = new Pool({ connectionString: urlStr });
    const c = await pool.connect();
    c.release();
    await pool.end();
    console.log(`✔ Database "${dbName}" raggiungibile`);
    return;
  } catch (e: any) {
    if (e?.code !== "3D000") throw e;
    console.log(`ℹ Database "${dbName}" non esiste. Lo creo...`);
  }

  const adminUrl = buildAdminUrl(urlStr);
  const adminPool = new Pool({ connectionString: adminUrl });
  const admin = await adminPool.connect();
  try {
    await admin.query(`CREATE DATABASE "${dbName}";`);
    console.log(`✔ Creato database "${dbName}"`);
  } finally {
    admin.release();
    await adminPool.end();
  }
}

async function runSeed(urlStr: string) {
  const pool = new Pool({ connectionString: urlStr });
  const client = await pool.connect();
  try {
    console.log("Connesso, eseguo bootstrap...");

    // Estensioni utili
    await client.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);
    await client.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`);

    // Slug tenants se esiste la colonna
    await client.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='tenants' AND column_name='slug') THEN
          UPDATE tenants
          SET slug = lower(regexp_replace(name, '\\s+', '-', 'g'))
          WHERE (slug IS NULL OR slug = '');
        END IF;
      END $$;
    `);

    // Utente root super-admin, già verificato
    await client.query(
      `
      INSERT INTO users (id, email, username, password_hash, is_platform_admin, created_at, email_verified_at)
      VALUES (gen_random_uuid(), $1, $2, $3, TRUE, NOW(), NOW())
      ON CONFLICT (username) DO UPDATE
      SET is_platform_admin = TRUE,
          password_hash = EXCLUDED.password_hash,
          email = EXCLUDED.email,
          email_verified_at = COALESCE(users.email_verified_at, NOW());
      `,
      ["root@tavo.local", "root", HASH]
    );

    console.log("✔ Utente 'root' pronto (username: root, password: Admin123!tavo, email verificata)");
  } finally {
    client.release();
    await pool.end();
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL mancante in .env");
  const cleanUrl = url.trim();
  await ensureDatabase(cleanUrl);
  await runSeed(cleanUrl);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
