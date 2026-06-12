/**
 * Per-fork setup: clone the repo’s migrated SQLite (`data/sqlite.db`) into a temp file.
 * Fresh `migrate` from zero can fail on legacy multi-statement migration files; the clone matches production schema.
 */
import fs from "fs";
import os from "os";
import path from "path";
import type Database from "better-sqlite3";
import BetterSqlite3 from "better-sqlite3";

const root = path.resolve(__dirname, "../../..");
const templateDb = path.join(root, "data", "sqlite.db");
const dbPath = path.join(os.tmpdir(), "tavo-reservations-integration.db");

if (fs.existsSync(dbPath)) {
  fs.unlinkSync(dbPath);
}

if (!fs.existsSync(templateDb)) {
  throw new Error(
    "Integration tests need data/sqlite.db (run `pnpm run db:migrate` once). Template not found: " +
      templateDb
  );
}

fs.copyFileSync(templateDb, dbPath);
process.env.DATABASE_URL = `file:${dbPath}`;

// Keep integration DB schema deterministic across machines/runs.
const bootstrapDb = new BetterSqlite3(dbPath);
try {
  const hasColumn = (tableName: string, columnName: string): boolean => {
    const rows = bootstrapDb
      .prepare(`PRAGMA table_info('${tableName}')`)
      .all() as Array<{ name: string }>;
    return rows.some((r) => r.name === columnName);
  };

  if (!hasColumn("global_floorplan_layouts", "updated_at")) {
    bootstrapDb.exec("ALTER TABLE global_floorplan_layouts ADD COLUMN updated_at TEXT");
  }
  bootstrapDb.exec(
    "UPDATE global_floorplan_layouts SET updated_at = created_at WHERE updated_at IS NULL"
  );
  if (!hasColumn("floorplan_assignments", "source_layout_id")) {
    bootstrapDb.exec("ALTER TABLE floorplan_assignments ADD COLUMN source_layout_id TEXT");
  }
  if (!hasColumn("floorplan_assignments", "source_layout_updated_at")) {
    bootstrapDb.exec("ALTER TABLE floorplan_assignments ADD COLUMN source_layout_updated_at TEXT");
  }
  if (!hasColumn("floorplan_assignments", "materialized_floorplan_id")) {
    bootstrapDb.exec("ALTER TABLE floorplan_assignments ADD COLUMN materialized_floorplan_id TEXT");
  }

  // Diversi test fanno `db.select().from(users).limit(1)` assumendo che il DB
  // template contenga almeno un utente. Su un checkout fresco (db:migrate da zero)
  // la tabella è vuota: seed di un utente di fallback per rendere la suite
  // indipendente dai dati locali di sviluppo.
  const userCount = bootstrapDb.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
  if (userCount.n === 0) {
    bootstrapDb
      .prepare(
        `INSERT INTO users (id, email, password_hash, display_name, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        "integration-fallback-user",
        "integration-fallback@test.local",
        "not-a-real-hash",
        "Integration Fallback",
        new Date().toISOString()
      );
  }
} finally {
  bootstrapDb.close();
}

const g = globalThis as unknown as { sqlite?: Database.Database };
if (g.sqlite) {
  try {
    g.sqlite.close();
  } catch {
    /* ignore */
  }
  g.sqlite = undefined;
}
