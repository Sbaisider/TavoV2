import "server-only";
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

// Singleton: reuse the same Database instance across module re-evaluation (Next.js can load
// this module twice, leading to two connections to the same file and writes not visible to reads).
const globalForDb = globalThis as unknown as { sqlite: Database.Database | undefined };
const sqlite = globalForDb.sqlite ?? new Database(dbPath);
if (!globalForDb.sqlite) {
  globalForDb.sqlite = sqlite;
  sqlite.pragma("foreign_keys = ON");
  // H5: WAL → letture concorrenti non bloccano lo scrittore (più client serata).
  // synchronous=NORMAL è il pairing consigliato con WAL (durabile, niente fsync per commit).
  // busy_timeout: attende invece di fallire subito con SQLITE_BUSY sotto contesa.
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("synchronous = NORMAL");
  sqlite.pragma("busy_timeout = 5000");
  if (process.env.NODE_ENV !== "production") {
    console.log("[db] sqlite path (absolute):", path.resolve(dbPath));
  }
}

export const db = drizzle(sqlite, { schema });

/** Same better-sqlite3 Database instance used by drizzle (for sync transactions). */
export const sqliteDb = sqlite;

/** Resolved absolute DB path (for logging / debugging split-brain). */
export const dbPathForLogging = path.resolve(dbPath);
