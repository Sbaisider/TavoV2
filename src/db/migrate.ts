import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import fs from "fs";
import path from "path";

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
 * If the DB was updated outside Drizzle (or a partial apply), 0028 can match the
 * target schema while `__drizzle_migrations` has no row — then the first ALTER ADD
 * `updated_at` fails with "duplicate column". Record 0028 as done when effects match.
 */
function ensureGlobalFloorplanSnapshotMetadataMigrationRecorded(): void {
  const journalTable = sqlite
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'"
    )
    .get();
  if (!journalTable) return;

  const hash =
    "490b69290bb07920791b6a52dd593f1a9918330eec9797131cb16fb639329251";
  const createdAt = 1772070600000;
  const already = sqlite
    .prepare("SELECT 1 FROM __drizzle_migrations WHERE hash = ?")
    .get(hash);
  if (already) return;

  const colNames = (table: string): string[] =>
    (
      sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
    ).map((r) => r.name);

  const globalCols = colNames("global_floorplan_layouts");
  const assignCols = colNames("floorplan_assignments");
  const looksApplied =
    globalCols.includes("updated_at") &&
    assignCols.includes("source_layout_id") &&
    assignCols.includes("source_layout_updated_at") &&
    assignCols.includes("materialized_floorplan_id");

  if (looksApplied) {
    sqlite
      .prepare(
        "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)"
      )
      .run(hash, createdAt);
  }
}

// Drizzle runs each migration batch inside BEGIN/COMMIT. SQLite ignores PRAGMA
// foreign_keys changes while a transaction is open, so 0026 cannot toggle FK in-SQL.
// Incoming FKs (table_reservations, event_table_live, …) block DROP venue_tables if ON.
sqlite.pragma("foreign_keys = OFF");
try {
  ensureGlobalFloorplanSnapshotMetadataMigrationRecorded();
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder });
  console.log("Migrations complete.");
} finally {
  sqlite.pragma("foreign_keys = ON");
  sqlite.close();
}
