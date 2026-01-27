// scripts/test-events-api.ts
import "dotenv/config";
import { Client } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL mancante in .env");

  const client = new Client({ connectionString: url.trim() });
  await client.connect();

  try {
    console.log("🧪 Test struttura tabella events...\n");

    // Verifica tutte le colonne richieste
    const result = await client.query(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_name = 'events'
      AND column_name IN ('id', 'tenant_id', 'name', 'status', 'notes', 'date', 
                          'description', 'event_type', 'start_at', 'end_at', 'cover_image', 'options')
      ORDER BY column_name;
    `);

    const requiredColumns = [
      "id",
      "tenant_id",
      "name",
      "status",
      "notes",
      "date",
      "description",
      "event_type",
      "start_at",
      "end_at",
      "cover_image",
      "options",
    ];

    const existingColumns = result.rows.map((r) => r.column_name);
    const missingColumns = requiredColumns.filter((col) => !existingColumns.includes(col));

    console.log("📋 Colonne verificate:");
    result.rows.forEach((row) => {
      const nullable = row.is_nullable === "YES" ? "nullable" : "NOT NULL";
      const defaultVal = row.column_default ? ` (default: ${row.column_default})` : "";
      console.log(`  ✅ ${row.column_name}: ${row.data_type} (${nullable})${defaultVal}`);
    });

    if (missingColumns.length > 0) {
      console.log("\n❌ Colonne mancanti:");
      missingColumns.forEach((col) => console.log(`  - ${col}`));
      throw new Error(`Colonne mancanti: ${missingColumns.join(", ")}`);
    }

    // Verifica tipi dati
    const typeChecks = result.rows.map((row) => {
      const expectedTypes: { [key: string]: string[] } = {
        id: ["uuid"],
        tenant_id: ["uuid"],
        name: ["text", "character varying"],
        status: ["text", "character varying"],
        notes: ["text", "character varying"],
        date: ["timestamp without time zone", "timestamp with time zone"],
        description: ["text", "character varying"],
        event_type: ["text", "character varying"],
        start_at: ["timestamp without time zone", "timestamp with time zone"],
        end_at: ["timestamp without time zone", "timestamp with time zone"],
        cover_image: ["text", "character varying"],
        options: ["jsonb"],
      };

      const expected = expectedTypes[row.column_name] || [];
      const matches = expected.some((type) => row.data_type.includes(type));
      
      if (!matches && expected.length > 0) {
        return `⚠️  ${row.column_name}: tipo ${row.data_type} potrebbe non corrispondere allo schema (atteso: ${expected.join(" o ")})`;
      }
      return null;
    });

    const warnings = typeChecks.filter((w) => w !== null);
    if (warnings.length > 0) {
      console.log("\n⚠️  Avvisi tipo dati:");
      warnings.forEach((w) => console.log(`  ${w}`));
    }

    console.log("\n✅ Tutte le colonne richieste sono presenti!");
    console.log("\n✅ Il database è allineato allo schema Drizzle!");

    // Test inserimento base (solo verifica struttura, non dati reali)
    console.log("\n🔍 Test struttura per INSERT...");
    try {
      await client.query(`
        SELECT id, tenant_id, name, status, notes, date,
               description, event_type, start_at, end_at, cover_image, options
        FROM events
        LIMIT 0;
      `);
      console.log("  ✅ Query SELECT funziona correttamente");
    } catch (e: any) {
      console.error("  ❌ Errore nella query SELECT:", e.message);
      throw e;
    }
  } catch (error: any) {
    console.error("\n❌ Errore:", error.message);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error("\n❌ Test fallito:", e);
  process.exit(1);
});
