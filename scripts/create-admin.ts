// scripts/create-admin.ts
import "dotenv/config";
import { Pool } from "pg";
import bcrypt from "bcryptjs";

async function main() {
  const username = process.argv[2] || "admin";
  const password = process.argv[3] || "admin123";
  const email = process.argv[4] || "admin@tavo.local";

  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("❌ DATABASE_URL mancante in .env");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: url.trim() });
  const client = await pool.connect();

  try {
    // Verifica se l'utente esiste già
    const existingUser = await client.query(
      `SELECT id, username, is_platform_admin FROM users WHERE username = $1 OR email = $2`,
      [username, email]
    );

    if (existingUser.rows.length > 0) {
      const user = existingUser.rows[0];
      console.log(`ℹ️  Utente "${user.username}" già esistente nel database`);
      
      if (!user.is_platform_admin) {
        // Aggiorna a platform admin
        await client.query(
          `UPDATE users SET is_platform_admin = TRUE, email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = $1`,
          [user.id]
        );
        console.log(`✅ Utente "${user.username}" promosso a platform admin`);
      } else {
        console.log(`✅ Utente "${user.username}" è già un platform admin`);
      }

      // Chiedi se vuoi cambiare la password
      console.log(`\n💡 Per cambiare la password usa:`);
      console.log(`   pnpm admin:change-password ${user.username} <nuova_password>`);
      return;
    }

    // Genera hash password
    console.log(`🔄 Genero hash per la password...`);
    const hash = await bcrypt.hash(password, 10);

    // Crea nuovo utente admin
    await client.query(
      `
      INSERT INTO users (
        email, 
        username, 
        password_hash, 
        is_platform_admin, 
        created_at, 
        email_verified_at
      )
      VALUES ($1, $2, $3, TRUE, NOW(), NOW())
      `,
      [email, username, hash]
    );

    console.log(`\n✅ Utente admin creato con successo!`);
    console.log(`   Username: ${username}`);
    console.log(`   Email: ${email}`);
    console.log(`   Password: ${password}`);
    console.log(`   Platform Admin: ✅`);
    console.log(`   Email verificata: ✅`);
    console.log(`\n🔐 Puoi accedere alla dashboard admin:`);
    console.log(`   URL: http://localhost:3000/console/admin/login`);
    console.log(`   Username: ${username}`);
    console.log(`   Password: ${password}`);
  } catch (error) {
    console.error("❌ Errore durante la creazione:", error);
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
