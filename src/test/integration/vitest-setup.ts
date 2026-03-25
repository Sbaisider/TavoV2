/**
 * Per-fork setup: clone the repo’s migrated SQLite (`data/sqlite.db`) into a temp file.
 * Fresh `migrate` from zero can fail on legacy multi-statement migration files; the clone matches production schema.
 */
import fs from "fs";
import os from "os";
import path from "path";
import type Database from "better-sqlite3";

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

const g = globalThis as unknown as { sqlite?: Database.Database };
if (g.sqlite) {
  try {
    g.sqlite.close();
  } catch {
    /* ignore */
  }
  g.sqlite = undefined;
}
