// scripts/change-admin-password.ts
import "dotenv/config";
import { Pool } from "pg";
import bcrypt from "bcryptjs";

async function main() {
  const username = process.argv[2];
  const newPassword = process.argv[3];

  if (!username || !newPassword) {
    console.error("❌ Uso: tsx scripts/change-admin-password.ts <username> <nuova_password>");
    console.error("   Esempio: tsx scripts/change-admin-password.ts admin miaPassword123");
    process.exit(1);
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("❌ DATABASE_URL mancante in .env");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url.trim() });
  const client = await pool.connect();

  try {
    // Verifica che l'utente esista
    const userCheck = await client.query(
      `SELECT id, username, is_platform_admin FROM users WHERE username = $1`,
      [username]
    );

    if (userCheck.rows.length === 0) {
      console.error(`❌ Utente "${username}" non trovato nel database`);
      process.exit(1);
    }

    const user = userCheck.rows[0];
    if (!user.is_platform_admin) {
      console.warn(`⚠️  Attenzione: l'utente "${username}" non è un platform admin`);
    }

    // Genera nuovo hash
    console.log(`🔄 Genero hash per la nuova password...`);
    const hash = await bcrypt.hash(newPassword, 10);

    // Aggiorna password nel database
    await client.query(
      `UPDATE users SET password_hash = $1 WHERE username = $2`,
      [hash, username]
    );

    console.log(`✅ Password aggiornata per l'utente "${username}"`);
    console.log(`   Username: ${username}`);
    console.log(`   Nuova password: ${newPassword}`);
    console.log(`   Hash: ${hash}`);
  } catch (error) {
    console.error("❌ Errore durante l'aggiornamento:", error);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
