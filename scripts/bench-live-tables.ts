/**
 * TS-1.2 — Benchmark p95 di GET /api/club/[clubSlug]/live-tables.
 *
 * Criterio dell'epica: dopo il passaggio a `withTenantRoute` il p95 locale
 * cresce al massimo di 15 ms. Lo script va eseguito PRIMA della prima ondata
 * del codemod (baseline) e DOPO l'ultima, con gli stessi parametri.
 *
 * Uso: pnpm bench:live-tables            (300 richieste, 30 di warmup)
 *      pnpm bench:live-tables -- --runs 1000
 *
 * DB temporaneo costruito dalle migrazioni + fixture deterministica (club
 * pilot con moduli attivi, owner, serata aperta, 30 tavoli live creati via
 * service): la misura è stabile, ripetibile e non tocca data/sqlite.db.
 * L'handler della route viene invocato direttamente (niente HTTP/Next server):
 * si misura il costo di guardie + service + DB, cioè quello che il codemod cambia.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import BetterSqlite3 from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const RUNS = (() => {
  const i = process.argv.indexOf("--runs");
  return i > -1 ? Math.max(1, Number(process.argv[i + 1]) || 300) : 300;
})();
const WARMUP = 30;
const TABLES = 30;

async function main(): Promise<void> {
  const root = path.resolve(__dirname, "..");
  const dbPath = path.join(os.tmpdir(), "tavo-bench-live-tables.db");
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    if (fs.existsSync(dbPath + suffix)) fs.unlinkSync(dbPath + suffix);
  }

  // --- DB dalle migrazioni + fixture (stesso pattern di e2e/global-setup.ts) ---
  const sqlite = new BetterSqlite3(dbPath);
  const uid = crypto.randomUUID();
  const tid = crypto.randomUUID();
  const lid = crypto.randomUUID();
  const eid = crypto.randomUUID();
  const clubSlug = "bench-club";
  try {
    sqlite.pragma("foreign_keys = OFF");
    migrate(drizzle(sqlite), { migrationsFolder: path.join(root, "drizzle") });
    sqlite.pragma("foreign_keys = ON");
    const now = new Date().toISOString();
    sqlite
      .prepare(
        "INSERT INTO users (id, email, password_hash, display_name, created_at, email_verified_at) VALUES (?,?,?,?,?,?)"
      )
      .run(uid, "bench@tavo.local", "x", "Bench User", now, Date.now());
    sqlite
      .prepare("INSERT INTO tenants (id, name, slug, type, status, plan, created_at) VALUES (?,?,?,?,?,?,?)")
      .run(tid, "Bench Club", clubSlug, "club", "active", "pilot", now);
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
      .run(lid, tid, "Sede Bench", "sede-bench", "Europe/Rome", 1, now, now);
    sqlite
      .prepare("INSERT INTO memberships (id, tenant_id, user_id, role, scope_type, created_at) VALUES (?,?,?,?,?,?)")
      .run(crypto.randomUUID(), tid, uid, "owner", "ALL", now);
    sqlite
      .prepare(
        "INSERT INTO events (id, tenant_id, location_id, name, date_start, date_end, status, visibility, currency, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
      )
      .run(eid, tid, lid, "Serata Bench", now, now, "open", "PRIVATE", "EUR", now);
  } finally {
    sqlite.close();
  }

  // DATABASE_URL PRIMA di qualunque import di @/: il singleton @/db si aggancia
  // al DB temporaneo, non a data/sqlite.db.
  process.env.DATABASE_URL = `file:${dbPath}`;

  const { createSessionToken, getCookieName } = await import("@/lib/auth");
  const liveTableService = await import("@/services/live-table.service");
  const { GET } = await import("@/app/api/club/[clubSlug]/live-tables/route");
  const { NextRequest } = await import("next/server");

  for (let i = 0; i < TABLES; i++) {
    const res = await liveTableService.createLiveEventVenueTable(tid, eid, {
      name: `Tavolo ${i + 1}`,
      capacity: 6,
      zone: i % 2 === 0 ? "Privé" : "Pista",
    });
    if (!res.ok) throw new Error(`Fixture tavolo ${i + 1} fallita: ${"code" in res ? res.code : "?"}`);
  }

  const token = await createSessionToken({
    uid,
    userId: uid,
    email: "bench@tavo.local",
    name: "Bench User",
    tenantId: tid,
    role: "owner",
    via: "password",
  });
  const cookie = `${getCookieName()}=${encodeURIComponent(token)}`;

  const call = async (): Promise<number> => {
    const headers = new Headers();
    headers.set("cookie", cookie);
    const req = new NextRequest(`http://localhost/api/club/${clubSlug}/live-tables?eventId=${eid}`, { headers });
    const t0 = process.hrtime.bigint();
    const res = await GET(req, { params: Promise.resolve({ clubSlug }) });
    const t1 = process.hrtime.bigint();
    if (res.status !== 200) throw new Error(`GET live-tables → ${res.status}`);
    return Number(t1 - t0) / 1e6;
  };

  for (let i = 0; i < WARMUP; i++) await call();
  const samples: number[] = [];
  for (let i = 0; i < RUNS; i++) samples.push(await call());

  samples.sort((a, b) => a - b);
  const pct = (p: number) => samples[Math.min(samples.length - 1, Math.ceil((p / 100) * samples.length) - 1)];
  const mean = samples.reduce((s, v) => s + v, 0) / samples.length;
  const round = (v: number) => Math.round(v * 1000) / 1000;

  const result = {
    route: "GET /api/club/[clubSlug]/live-tables",
    runs: RUNS,
    warmup: WARMUP,
    tables: TABLES,
    p50_ms: round(pct(50)),
    p95_ms: round(pct(95)),
    p99_ms: round(pct(99)),
    mean_ms: round(mean),
    max_ms: round(samples[samples.length - 1]),
  };
  console.log(JSON.stringify(result));
  console.log(
    `p50 ${result.p50_ms} ms | p95 ${result.p95_ms} ms | p99 ${result.p99_ms} ms | media ${result.mean_ms} ms | max ${result.max_ms} ms (${RUNS} richieste, ${TABLES} tavoli)`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
