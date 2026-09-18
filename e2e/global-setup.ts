import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import BetterSqlite3 from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

/**
 * Setup E2E (TS-0.2): DB dedicato `data/e2e.db`, ricreato VUOTO dalle
 * migrazioni a ogni run e seedato in TypeScript. Gli E2E non toccano più il
 * database di sviluppo `data/sqlite.db`.
 *
 * Seed deterministico:
 *   - utente smoke:          smoke@tavo.local / SmokeTest-2026 (owner di `smoke-club`)
 *   - serata aperta:         "Serata Smoke" sul club smoke
 *   - platform admin:        pa-smoke@tavo.local / SmokeTest-2026 (claim `pa` al login)
 *
 * Il webServer di Playwright riceve DATABASE_URL=file:data/e2e.db
 * (vedi playwright.config.ts).
 */
export default async function globalSetup(): Promise<void> {
  const root = path.resolve(__dirname, "..");
  const dbPath = path.join(root, "data", "e2e.db");

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    if (fs.existsSync(dbPath + suffix)) fs.unlinkSync(dbPath + suffix);
  }

  const sqlite = new BetterSqlite3(dbPath);
  try {
    sqlite.pragma("foreign_keys = OFF");
    migrate(drizzle(sqlite), { migrationsFolder: path.join(root, "drizzle") });
    sqlite.pragma("foreign_keys = ON");

    const now = new Date().toISOString();
    const passwordHash = bcrypt.hashSync("SmokeTest-2026", 10);

    // Utente smoke + club + sede + membership owner.
    const uid = crypto.randomUUID();
    const tid = crypto.randomUUID();
    const lid = crypto.randomUUID();
    sqlite
      .prepare(
        "INSERT INTO users (id, email, password_hash, display_name, created_at, email_verified_at) VALUES (?,?,?,?,?,?)"
      )
      .run(uid, "smoke@tavo.local", passwordHash, "Smoke Tester", now, Date.now());
    sqlite
      .prepare(
        "INSERT INTO tenants (id, name, slug, type, status, plan, created_at) VALUES (?,?,?,?,?,?,?)"
      )
      .run(tid, "Smoke Club", "smoke-club", "club", "active", "pilot", now);
    // TS-1.1: il tenant di test nasce entitled (piano pilot + moduli attivi),
    // altrimenti il gate requireModule('club') del layout bloccherebbe gli E2E.
    for (const moduleKey of ["core", "club"]) {
      sqlite
        .prepare(
          "INSERT INTO tenant_modules (id, tenant_id, module_key, status, activated_at, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)"
        )
        .run(crypto.randomUUID(), tid, moduleKey, "active", now, "manual", now, now);
    }
    sqlite
      .prepare(
        "INSERT INTO locations (id, tenant_id, name, slug, timezone, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)"
      )
      .run(lid, tid, "Sede Smoke", "sede-smoke", "Europe/Rome", 1, now, now);
    sqlite
      .prepare(
        "INSERT INTO memberships (id, tenant_id, user_id, role, scope_type, created_at) VALUES (?,?,?,?,?,?)"
      )
      .run(crypto.randomUUID(), tid, uid, "owner", "ALL", now);

    // Serata aperta.
    sqlite
      .prepare(
        "INSERT INTO events (id, tenant_id, location_id, name, date_start, date_end, status, visibility, currency, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
      )
      .run(crypto.randomUUID(), tid, lid, "Serata Smoke", now, now, "open", "PRIVATE", "EUR", now);

    // Platform admin (prerequisito dei flussi admin E2E, TS-2.3).
    const adminId = crypto.randomUUID();
    sqlite
      .prepare(
        "INSERT INTO users (id, email, password_hash, display_name, created_at, email_verified_at) VALUES (?,?,?,?,?,?)"
      )
      .run(adminId, "pa-smoke@tavo.local", passwordHash, "Smoke Platform Admin", now, Date.now());
    sqlite
      .prepare("INSERT INTO platform_admins (user_id, created_at) VALUES (?,?)")
      .run(adminId, now);

    console.log("[e2e] data/e2e.db creato dalle migrazioni e seedato (smoke + platform admin).");
  } finally {
    sqlite.close();
  }
}
