// scripts/check-events-schema.ts
import "dotenv/config";
import { Client } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL mancante in .env");

  const client = new Client({ connectionString: url.trim() });
  await client.connect();

  try {
    // Verifica colonne esistenti nella tabella events
    const result = await client.query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'events'
      ORDER BY column_name;
    `);

    console.log("\n📋 Colonne esistenti nella tabella 'events':");
    result.rows.forEach((row) => {
      console.log(`  - ${row.column_name} (${row.data_type}, nullable: ${row.is_nullable})`);
    });

    // Verifica colonne mancanti
    const requiredColumns = [
      "description",
      "event_type",
      "start_at",
      "end_at",
      "cover_image",
      "options",
    ];

    const existingColumns = result.rows.map((r) => r.column_name);
    const missingColumns = requiredColumns.filter((col) => !existingColumns.includes(col));

    if (missingColumns.length > 0) {
      console.log("\n⚠️  Colonne mancanti:");
      missingColumns.forEach((col) => console.log(`  - ${col}`));
      return missingColumns;
    } else {
      console.log("\n✅ Tutte le colonne richieste sono presenti!");
      return [];
    }
  } finally {
    await client.end();
  }
}

main()
  .then((missing) => {
    if (missing.length > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  })
  .catch((e) => {
    console.error("❌ Errore:", e);
    process.exit(1);
  });
