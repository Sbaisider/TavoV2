/**
 * One-time schema recovery: ensure `formats` table and `events.format_id` exist
 * so the app can run without "no such table: formats".
 *
 * Does NOT touch __drizzle_migrations. Applies only the minimal SQL needed to
 * align the DB with src/db/schema.ts (formats table + events.format_id).
 * Idempotent: skips steps that are already in place.
 *
 * Usage: pnpm run db:migrate:formats-recovery
 */
import path from "path";
import Database from "better-sqlite3";

// Same path resolution as src/db/index.ts (no app import to avoid Next/singleton)
function getDbPath(): string {
  const url = process.env.DATABASE_URL;
  if (url?.startsWith("file:")) {
    const sub = url.slice(5).trim();
    return path.isAbsolute(sub) ? path.normalize(sub) : path.resolve(process.cwd(), sub);
  }
  const relative = (url as string) || "data/sqlite.db";
  return path.resolve(process.cwd(), relative);
}

function main(): void {
  const dbPath = getDbPath();
  console.log("Formats schema recovery: DB path:", dbPath);

  const db = new Database(dbPath);

  try {
    const hasFormats = db.prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='formats'"
    ).get();

    if (!hasFormats) {
      console.log("Creating table 'formats'...");
      db.exec(`
        CREATE TABLE IF NOT EXISTS "formats" (
          "id" TEXT PRIMARY KEY NOT NULL,
          "tenant_id" TEXT NOT NULL REFERENCES "tenants"("id"),
          "name" TEXT NOT NULL,
          "description" TEXT,
          "created_at" TEXT NOT NULL
        )
      `);
      console.log("Creating unique index formats_tenant_name_unique...");
      db.exec(
        `CREATE UNIQUE INDEX IF NOT EXISTS "formats_tenant_name_unique" ON "formats" ("tenant_id", "name")`
      );
    } else {
      console.log("Table 'formats' already exists. Skipping.");
    }

    const eventsExists = db.prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='events'"
    ).get();
    if (!eventsExists) {
      console.log("Table 'events' not found. Skipping column check.");
      return;
    }

    const columns = db.prepare("PRAGMA table_info(events)").all() as { name: string }[];
    const hasFormatId = columns.some((c) => c.name === "format_id");
    if (!hasFormatId) {
      console.log("Adding column events.format_id...");
      db.exec(
        `ALTER TABLE "events" ADD COLUMN "format_id" TEXT REFERENCES "formats"("id")`
      );
      console.log("Done.");
    } else {
      console.log("Column events.format_id already exists. Skipping.");
    }

    console.log("Formats schema recovery complete.");
  } finally {
    db.close();
  }
}

main();
