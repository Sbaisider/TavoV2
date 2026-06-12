/**
 * Seed di prova manuale: utente verificato + club + membership owner.
 * Idempotente. Credenziali: smoke@tavo.local / SmokeTest-2026
 * Uso: node scripts/seed-smoke-user.cjs
 */
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const crypto = require("crypto");
const path = require("path");

const db = new Database(path.join(__dirname, "..", "data", "sqlite.db"));
const now = new Date().toISOString();

const existing = db.prepare("SELECT id FROM users WHERE email = ?").get("smoke@tavo.local");
if (existing) {
  console.log("smoke user already exists");
  process.exit(0);
}

const uid = crypto.randomUUID();
const tid = crypto.randomUUID();
const lid = crypto.randomUUID();
const hash = bcrypt.hashSync("SmokeTest-2026", 10);

db.prepare(
  "INSERT INTO users (id, email, password_hash, display_name, created_at, email_verified_at) VALUES (?,?,?,?,?,?)"
).run(uid, "smoke@tavo.local", hash, "Smoke Tester", now, Date.now());
db.prepare(
  "INSERT INTO tenants (id, name, slug, type, status, plan, created_at) VALUES (?,?,?,?,?,?,?)"
).run(tid, "Smoke Club", "smoke-club", "club", "active", "test", now);
db.prepare(
  "INSERT INTO locations (id, tenant_id, name, slug, timezone, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)"
).run(lid, tid, "Sede Smoke", "sede-smoke", "Europe/Rome", 1, now, now);
db.prepare(
  "INSERT INTO memberships (id, tenant_id, user_id, role, scope_type, created_at) VALUES (?,?,?,?,?,?)"
).run(crypto.randomUUID(), tid, uid, "owner", "ALL", now);

console.log("seeded: smoke@tavo.local / SmokeTest-2026 — club: smoke-club");
