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

// Drizzle runs each migration batch inside BEGIN/COMMIT. SQLite ignores PRAGMA
// foreign_keys changes while a transaction is open, so 0026 cannot toggle FK in-SQL.
// Incoming FKs (table_reservations, event_table_live, …) block DROP venue_tables if ON.
sqlite.pragma("foreign_keys = OFF");
try {
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder });
  console.log("Migrations complete.");
} finally {
  sqlite.pragma("foreign_keys = ON");
  sqlite.close();
}
