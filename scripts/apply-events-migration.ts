// scripts/apply-events-migration.ts
import "dotenv/config";
import { Client } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL mancante in .env");

  const client = new Client({ connectionString: url.trim() });
  await client.connect();

  try {
    console.log("🔄 Applicazione migrazione eventi...\n");

    // Verifica colonne esistenti
    const result = await client.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'events';
    `);

    const existingColumns = result.rows.map((r) => r.column_name);
    const migrations: string[] = [];

    // Aggiungi colonne mancanti
    if (!existingColumns.includes("description")) {
      migrations.push('ALTER TABLE "events" ADD COLUMN "description" text;');
    }

    if (!existingColumns.includes("event_type")) {
      migrations.push('ALTER TABLE "events" ADD COLUMN "event_type" text;');
    }

    if (!existingColumns.includes("start_at")) {
      migrations.push('ALTER TABLE "events" ADD COLUMN "start_at" timestamp;');
    }

    if (!existingColumns.includes("end_at")) {
      migrations.push('ALTER TABLE "events" ADD COLUMN "end_at" timestamp;');
    }

    if (!existingColumns.includes("cover_image")) {
      migrations.push('ALTER TABLE "events" ADD COLUMN "cover_image" text;');
    }

    if (!existingColumns.includes("options")) {
      migrations.push('ALTER TABLE "events" ADD COLUMN "options" jsonb;');
    }

    if (migrations.length === 0) {
      console.log("✅ Tutte le colonne sono già presenti. Nessuna migrazione necessaria.");
      return;
    }

    console.log(`📝 Applicando ${migrations.length} ALTER TABLE...\n`);

    // Applica migrazioni in una transazione
    await client.query("BEGIN");
    try {
      for (const sql of migrations) {
        console.log(`  → ${sql}`);
        await client.query(sql);
      }
      await client.query("COMMIT");
      console.log("\n✅ Migrazione completata con successo!");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }

    // Verifica finale
    const verifyResult = await client.query(`
      SELECT column_name, data_type
      FROM information_schema.columns
      WHERE table_name = 'events'
      AND column_name IN ('description', 'event_type', 'start_at', 'end_at', 'cover_image', 'options')
      ORDER BY column_name;
    `);

    console.log("\n📋 Colonne verificate:");
    verifyResult.rows.forEach((row) => {
      console.log(`  ✅ ${row.column_name} (${row.data_type})`);
    });
  } catch (error: any) {
    console.error("\n❌ Errore durante la migrazione:", error.message);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error("❌ Errore:", e);
  process.exit(1);
});
