// scripts/fix-start-at-nullable.ts
// Opzionale: rende start_at nullable per allinearlo perfettamente allo schema Drizzle
import "dotenv/config";
import { Client } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL mancante in .env");

  const client = new Client({ connectionString: url.trim() });
  await client.connect();

  try {
    console.log("🔍 Verifica stato start_at...\n");

    // Verifica se start_at è NOT NULL
    const result = await client.query(`
      SELECT column_name, is_nullable, data_type
      FROM information_schema.columns
      WHERE table_name = 'events' AND column_name = 'start_at';
    `);

    if (result.rows.length === 0) {
      console.error("❌ Colonna start_at non trovata!");
      return;
    }

    const col = result.rows[0];
    console.log(`📋 Stato attuale: ${col.column_name} (${col.data_type}, nullable: ${col.is_nullable})`);

    if (col.is_nullable === "NO") {
      console.log("\n⚠️  start_at è NOT NULL, ma nello schema Drizzle è nullable.");
      console.log("   Verificando se ci sono eventi senza start_at...\n");

      const eventsCheck = await client.query(`
        SELECT COUNT(*) as total, COUNT(start_at) as with_start_at
        FROM events;
      `);

      const { total, with_start_at } = eventsCheck.rows[0];
      const withoutStartAt = parseInt(total) - parseInt(with_start_at);

      console.log(`   Totale eventi: ${total}`);
      console.log(`   Con start_at: ${with_start_at}`);
      console.log(`   Senza start_at: ${withoutStartAt}`);

      if (withoutStartAt > 0) {
        console.log("\n⚠️  Ci sono eventi senza start_at. Popoliamo start_at da date se necessario...\n");
        
        await client.query("BEGIN");
        try {
          // Popola start_at da date se mancante
          await client.query(`
            UPDATE events
            SET start_at = date
            WHERE start_at IS NULL AND date IS NOT NULL;
          `);
          await client.query("COMMIT");
          console.log("   ✅ start_at popolato da date dove necessario");
        } catch (e) {
          await client.query("ROLLBACK");
          throw e;
        }
      }

      console.log("\n🔄 Rendendo start_at nullable...\n");
      
      await client.query("BEGIN");
      try {
        await client.query(`ALTER TABLE "events" ALTER COLUMN "start_at" DROP NOT NULL;`);
        await client.query("COMMIT");
        console.log("✅ start_at ora è nullable (allineato allo schema Drizzle)");
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      }
    } else {
      console.log("✅ start_at è già nullable (già allineato allo schema Drizzle)");
    }
  } catch (error: any) {
    console.error("\n❌ Errore:", error.message);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error("\n❌ Operazione fallita:", e);
  process.exit(1);
});
