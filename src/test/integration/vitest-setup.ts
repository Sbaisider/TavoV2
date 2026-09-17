/**
 * Per-fork setup (TS-0.2): il DB dei test integration viene creato VUOTO
 * applicando le migrazioni di `drizzle/` (stessa logica di `pnpm db:migrate`)
 * e popolato dal seed TypeScript `src/test/fixtures/seed.ts`.
 *
 * Niente più clone di `data/sqlite.db`, niente blocco di ALTER correttivi,
 * niente utente di fallback: da un checkout pulito la suite gira senza alcun
 * database preesistente, e ogni drift tra migrazioni e schema emerge subito.
 */
import fs from "fs";
import os from "os";
import path from "path";
import type Database from "better-sqlite3";
import BetterSqlite3 from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { seedIntegrationFixtures } from "../fixtures/seed";

const root = path.resolve(__dirname, "../../..");
const dbPath = path.join(os.tmpdir(), "tavo-reservations-integration.db");

// Close any DB connection left open by a previous test file. The forks pool can keep the
// `@/db` singleton (and its open OS handle on `dbPath`) alive across files; swapping the
// file on disk under a live handle corrupts the image. Must run BEFORE unlink + create.
const g = globalThis as unknown as { sqlite?: Database.Database };
if (g.sqlite) {
  try {
    g.sqlite.close();
  } catch {
    /* ignore */
  }
  g.sqlite = undefined;
}

// Remove the previous DB AND its WAL sidecars: `@/db` opens in journal_mode=WAL, so a
// prior run leaves `-wal`/`-shm` files that would be recovered into the new image on
// open → "database disk image is malformed".
for (const suffix of ["", "-wal", "-shm", "-journal"]) {
  const sidecar = dbPath + suffix;
  if (fs.existsSync(sidecar)) {
    fs.unlinkSync(sidecar);
  }
}

// DB nuovo dalle migrazioni. PRAGMA foreign_keys OFF durante l'apply, come in
// src/db/migrate.ts (Drizzle esegue i batch dentro BEGIN/COMMIT).
const sqlite = new BetterSqlite3(dbPath);
try {
  sqlite.pragma("foreign_keys = OFF");
  migrate(drizzle(sqlite), { migrationsFolder: path.join(root, "drizzle") });
  sqlite.pragma("foreign_keys = ON");
  seedIntegrationFixtures(sqlite);
} finally {
  sqlite.close();
}

process.env.DATABASE_URL = `file:${dbPath}`;
