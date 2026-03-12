import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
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

const sqlite = new Database(getDbPath());
const db = drizzle(sqlite, { schema });
const migrationsFolder = path.join(process.cwd(), "drizzle");

migrate(db, { migrationsFolder });
console.log("Migrations complete.");
sqlite.close();
