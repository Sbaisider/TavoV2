import { migrate } from "drizzle-orm/better-sqlite3/migrator";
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

const sqlite = new Database(getDbPath());
const db = drizzle(sqlite, { schema });
const migrationsFolder = path.join(process.cwd(), "drizzle");

migrate(db, { migrationsFolder });
console.log("Migrations complete.");
sqlite.close();
