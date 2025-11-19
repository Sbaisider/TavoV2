/* Seed admin/admin123 per Postgres via Drizzle/pg */
const pg = require("pg");
const bcrypt = require("bcryptjs");

const url =
  process.env.DATABASE_URL ||
  "postgres://app_user:app_user_pwd@localhost:5432/tavo_dev";

(async () => {
  const pool = new pg.Pool({ connectionString: url });
  try {
    const password = "admin123";
    const hash = await bcrypt.hash(password, 10);

    // Tabella users secondo schema: id uuid default, email text, username text UNIQUE,
    // password_hash text, is_platform_admin boolean, created_at timestamp. :contentReference[oaicite:1]{index=1}
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email TEXT NOT NULL,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        is_platform_admin BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // NON passiamo 'id' così Postgres usa il default (uuid random)
    await pool.query(
      `
      INSERT INTO users (email, username, password_hash, is_platform_admin)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (username) DO UPDATE
      SET password_hash = EXCLUDED.password_hash,
          is_platform_admin = EXCLUDED.is_platform_admin
      `,
      ["admin@example.com", "admin", hash, true]
    );

    console.log("✅ Seed completato: admin / admin123");
  } catch (e) {
    console.error("Seed error:", e);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
