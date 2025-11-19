import "dotenv/config";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import path from "path";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL mancante in .env");

  const client = new Client({ connectionString: url.trim() });
  await client.connect();

  const db = drizzle(client);
  const folder = path.resolve("./drizzle/migrations");
  console.log("➡️  Applico migrazioni da:", folder);

  await migrate(db, { migrationsFolder: folder });

  await client.end();
  console.log("✅ Migrazioni applicate");
}

main().catch((e) => {
  console.error("❌ Errore migrazioni:", e);
  process.exit(1);
});
