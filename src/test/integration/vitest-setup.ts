/**
 * Per-fork setup: clone the repo’s migrated SQLite (`data/sqlite.db`) into a temp file.
 * Fresh `migrate` from zero can fail on legacy multi-statement migration files; the clone matches production schema.
 */
import fs from "fs";
import os from "os";
import path from "path";
import type Database from "better-sqlite3";
import BetterSqlite3 from "better-sqlite3";

const root = path.resolve(__dirname, "../../..");
const templateDb = path.join(root, "data", "sqlite.db");
const dbPath = path.join(os.tmpdir(), "tavo-reservations-integration.db");

// Close any DB connection left open by a previous test file. The forks pool can keep the
// `@/db` singleton (and its open OS handle on `dbPath`) alive across files; swapping the
// file on disk under a live handle corrupts the image. Must run BEFORE unlink + copy.
const g = globalThis as unknown as { sqlite?: Database.Database };
if (g.sqlite) {
  try {
    g.sqlite.close();
  } catch {
    /* ignore */
  }
  g.sqlite = undefined;
}

// Remove the previous clone AND its WAL sidecars. `@/db` opens in journal_mode=WAL, so a
// prior run leaves `-wal`/`-shm` files. Copying a fresh template `.db` over only the main
// file while stale sidecars remain makes SQLite recover mismatched WAL frames into the new
// image on open → "database disk image is malformed". Delete all of them before the copy.
for (const suffix of ["", "-wal", "-shm", "-journal"]) {
  const sidecar = dbPath + suffix;
  if (fs.existsSync(sidecar)) {
    fs.unlinkSync(sidecar);
  }
}

if (!fs.existsSync(templateDb)) {
  throw new Error(
    "Integration tests need data/sqlite.db (run `pnpm run db:migrate` once). Template not found: " +
      templateDb
  );
}

// Checkpoint del template: con il dev server aperto in WAL, migrazioni appena applicate
// possono vivere solo in `data/sqlite.db-wal`. Copiare solo il file principale produrrebbe
// un clone con lo schema vecchio. Il checkpoint può tornare busy (writer attivo): in quel
// caso copiamo anche i sidecar così l'open del clone recupera i frame WAL pendenti.
try {
  const template = new BetterSqlite3(templateDb);
  try {
    template.pragma("wal_checkpoint(TRUNCATE)");
  } finally {
    template.close();
  }
} catch {
  /* template lockato: ripieghiamo sulla copia dei sidecar qui sotto */
}

fs.copyFileSync(templateDb, dbPath);
for (const suffix of ["-wal", "-shm"]) {
  const src = templateDb + suffix;
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dbPath + suffix);
  }
}
process.env.DATABASE_URL = `file:${dbPath}`;

// Keep integration DB schema deterministic across machines/runs.
const bootstrapDb = new BetterSqlite3(dbPath);
try {
  const hasColumn = (tableName: string, columnName: string): boolean => {
    const rows = bootstrapDb
      .prepare(`PRAGMA table_info('${tableName}')`)
      .all() as Array<{ name: string }>;
    return rows.some((r) => r.name === columnName);
  };

  if (!hasColumn("global_floorplan_layouts", "updated_at")) {
    bootstrapDb.exec("ALTER TABLE global_floorplan_layouts ADD COLUMN updated_at TEXT");
  }
  bootstrapDb.exec(
    "UPDATE global_floorplan_layouts SET updated_at = created_at WHERE updated_at IS NULL"
  );
  if (!hasColumn("floorplan_assignments", "source_layout_id")) {
    bootstrapDb.exec("ALTER TABLE floorplan_assignments ADD COLUMN source_layout_id TEXT");
  }
  if (!hasColumn("floorplan_assignments", "source_layout_updated_at")) {
    bootstrapDb.exec("ALTER TABLE floorplan_assignments ADD COLUMN source_layout_updated_at TEXT");
  }
  if (!hasColumn("floorplan_assignments", "materialized_floorplan_id")) {
    bootstrapDb.exec("ALTER TABLE floorplan_assignments ADD COLUMN materialized_floorplan_id TEXT");
  }

  // 0058 auth hardening: garantisce le colonne anche se il template data/sqlite.db
  // di un checkout è anteriore alla migration (idempotente, come sopra).
  if (!hasColumn("users", "tokens_valid_after")) {
    bootstrapDb.exec("ALTER TABLE users ADD COLUMN tokens_valid_after integer DEFAULT 0 NOT NULL");
  }
  if (!hasColumn("users", "last_totp_step")) {
    bootstrapDb.exec("ALTER TABLE users ADD COLUMN last_totp_step integer");
  }
  if (!hasColumn("auth_challenges", "remember_me")) {
    bootstrapDb.exec("ALTER TABLE auth_challenges ADD COLUMN remember_me integer DEFAULT 0 NOT NULL");
  }
  if (!hasColumn("auth_challenges", "method")) {
    bootstrapDb.exec("ALTER TABLE auth_challenges ADD COLUMN method text");
  }
  if (!hasColumn("oauth_states", "remember_me")) {
    bootstrapDb.exec("ALTER TABLE oauth_states ADD COLUMN remember_me integer DEFAULT 0 NOT NULL");
  }

  // 0059 PIN staff + devices: garantisce colonne e tabella anche su template anteriori.
  if (!hasColumn("users", "account_type")) {
    bootstrapDb.exec("ALTER TABLE users ADD COLUMN account_type text DEFAULT 'email' NOT NULL");
  }
  if (!hasColumn("users", "pin_hash")) {
    bootstrapDb.exec("ALTER TABLE users ADD COLUMN pin_hash text");
  }
  const hasTable = (tableName: string): boolean =>
    Boolean(
      bootstrapDb
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(tableName)
    );
  if (!hasTable("devices")) {
    bootstrapDb.exec(
      `CREATE TABLE devices (
        id text PRIMARY KEY NOT NULL,
        tenant_id text NOT NULL,
        name text NOT NULL,
        token_hash text,
        pairing_code_hash text,
        pairing_expires_at integer,
        paired_at integer,
        last_seen_at integer,
        created_by_user_id text NOT NULL,
        created_at integer NOT NULL,
        revoked_at integer
      )`
    );
    bootstrapDb.exec(
      "CREATE UNIQUE INDEX devices_token_hash_unique ON devices (token_hash)"
    );
  }

  // 0060 push subscriptions: garantisce la tabella anche su template anteriori.
  if (!hasTable("push_subscriptions")) {
    bootstrapDb.exec(
      `CREATE TABLE push_subscriptions (
        id text PRIMARY KEY NOT NULL,
        user_id text NOT NULL,
        endpoint text NOT NULL,
        p256dh text NOT NULL,
        auth text NOT NULL,
        user_agent text,
        created_at text NOT NULL
      )`
    );
    bootstrapDb.exec(
      "CREATE UNIQUE INDEX push_subscriptions_endpoint_unique ON push_subscriptions (endpoint)"
    );
  }

  // 0062 invites scope: garantisce le colonne scope sull'invito anche su template anteriori.
  if (!hasColumn("invites", "scope_type")) {
    bootstrapDb.exec("ALTER TABLE invites ADD COLUMN scope_type text DEFAULT 'ALL' NOT NULL");
  }
  if (!hasColumn("invites", "scope_location_ids_json")) {
    bootstrapDb.exec("ALTER TABLE invites ADD COLUMN scope_location_ids_json text");
  }

  // 0064 over-budget: garantisce le colonne su event_orders anche su template anteriori.
  if (!hasColumn("event_orders", "over_budget")) {
    bootstrapDb.exec("ALTER TABLE event_orders ADD COLUMN over_budget INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasColumn("event_orders", "over_budget_cents")) {
    bootstrapDb.exec("ALTER TABLE event_orders ADD COLUMN over_budget_cents INTEGER NOT NULL DEFAULT 0");
  }

  // 0061 idempotency_keys: garantisce la tabella anche su template anteriori.
  if (!hasTable("idempotency_keys")) {
    bootstrapDb.exec(
      `CREATE TABLE idempotency_keys (
        id text PRIMARY KEY NOT NULL,
        tenant_id text DEFAULT '' NOT NULL,
        scope text NOT NULL,
        idem_key text NOT NULL,
        user_id text,
        request_hash text,
        status_code integer,
        response_body text,
        state text NOT NULL,
        created_at integer NOT NULL,
        completed_at integer
      )`
    );
    bootstrapDb.exec(
      "CREATE UNIQUE INDEX idempotency_keys_scope_key_unique ON idempotency_keys (tenant_id, scope, idem_key)"
    );
  }

  // Diversi test fanno `db.select().from(users).limit(1)` assumendo che il DB
  // template contenga almeno un utente. Su un checkout fresco (db:migrate da zero)
  // la tabella è vuota: seed di un utente di fallback per rendere la suite
  // indipendente dai dati locali di sviluppo.
  const userCount = bootstrapDb.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
  if (userCount.n === 0) {
    bootstrapDb
      .prepare(
        `INSERT INTO users (id, email, password_hash, display_name, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        "integration-fallback-user",
        "integration-fallback@test.local",
        "not-a-real-hash",
        "Integration Fallback",
        new Date().toISOString()
      );
  }
} finally {
  bootstrapDb.close();
}
