import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import fs from "fs";
import path from "path";
import { createHash } from "crypto";

function getDbPath(): string {
  const url = process.env.DATABASE_URL;
  if (url?.startsWith("file:")) {
    const sub = url.slice(5).trim();
    return path.isAbsolute(sub) ? path.normalize(sub) : path.resolve(process.cwd(), sub);
  }
  const relative = (url as string) || "data/sqlite.db";
  return path.resolve(process.cwd(), relative);
}

const dbPath = getDbPath();
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const sqlite = new Database(dbPath);
const migrationsFolder = path.join(process.cwd(), "drizzle");

/**
 * Adozione della baseline (TS-0.2). Le 67 migrazioni SQLite storiche sono
 * archiviate in `drizzle-legacy/` e sostituite dalla singola `0000_baseline`,
 * generata da `schema.ts` e verificata identica al DB reale con
 * `scripts/check-schema-drift.ts`.
 *
 * Un database ESISTENTE (dev, istanza demo) contiene già lo schema ma non ha
 * righe in `__drizzle_migrations` per la baseline: eseguirla farebbe fallire i
 * CREATE TABLE. Se il DB ha già lo schema (tabella `users` presente) e la
 * baseline non risulta applicata, la registriamo come applicata senza
 * eseguirla, con lo stesso hash (sha256 del file) e lo stesso `created_at`
 * (campo `when` del journal) che userebbe Drizzle.
 *
 * Un database NUOVO (test, E2E, CI) non ha la tabella `users`: la funzione non
 * fa nulla e Drizzle applica la baseline normalmente.
 */
function adoptBaselineIfNeeded(): void {
  const hasSchema = sqlite
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get();
  if (!hasSchema) return;

  const journal = JSON.parse(
    fs.readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8")
  ) as { entries: { tag: string; when: number }[] };
  const baseline = journal.entries[0];
  if (!baseline) return;

  const sqlPath = path.join(migrationsFolder, `${baseline.tag}.sql`);
  const hash = createHash("sha256").update(fs.readFileSync(sqlPath).toString()).digest("hex");

  sqlite.exec(
    "CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC)"
  );
  const already = sqlite.prepare("SELECT 1 FROM __drizzle_migrations WHERE hash = ?").get(hash);
  if (already) return;

  sqlite
    .prepare("INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)")
    .run(hash, baseline.when);
  console.log(`Baseline ${baseline.tag} adottata su database esistente (nessuna esecuzione).`);
}

// Drizzle runs each migration batch inside BEGIN/COMMIT. SQLite ignores PRAGMA
// foreign_keys changes while a transaction is open, so a migration cannot toggle
// FK in-SQL; keep them OFF for the whole run like the legacy flow did.
sqlite.pragma("foreign_keys = OFF");
try {
  adoptBaselineIfNeeded();
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder });
  console.log("Migrations complete.");
} finally {
  sqlite.pragma("foreign_keys = ON");
  sqlite.close();
}
