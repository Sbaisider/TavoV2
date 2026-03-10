import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import path from "path";

function getDbPath(): string {
  const url = process.env.DATABASE_URL;
  if (url?.startsWith("file:")) {
    return path.resolve(process.cwd(), url.slice(5).trim());
  }
  return path.resolve(process.cwd(), (url as string) || "data/sqlite.db");
}

const dbPath = getDbPath();
if (process.env.NODE_ENV !== "production") {
  console.log("[db] sqlite path:", dbPath);
}

const sqlite = new Database(dbPath);
// Ensure foreign key constraints are enforced consistently.
sqlite.pragma("foreign_keys = ON");

export const db = drizzle(sqlite, { schema });

/** Same better-sqlite3 Database instance used by drizzle (for sync transactions). */
export const sqliteDb = sqlite;
