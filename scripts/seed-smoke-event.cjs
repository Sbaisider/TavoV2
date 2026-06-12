/** Serata aperta nel club smoke per test manuali/SSE. Stampa l'eventId. */
const Database = require("better-sqlite3");
const crypto = require("crypto");
const path = require("path");

const db = new Database(path.join(__dirname, "..", "data", "sqlite.db"));
const tenant = db.prepare("SELECT id FROM tenants WHERE slug = ?").get("smoke-club");
if (!tenant) {
  console.error("smoke-club missing: run seed-smoke-user.cjs first");
  process.exit(1);
}
const existing = db
  .prepare("SELECT id FROM events WHERE tenant_id = ? AND status = 'open'")
  .get(tenant.id);
if (existing) {
  console.log(existing.id);
  process.exit(0);
}
const location = db.prepare("SELECT id FROM locations WHERE tenant_id = ?").get(tenant.id);
const id = crypto.randomUUID();
const now = new Date().toISOString();
db.prepare(
  "INSERT INTO events (id, tenant_id, location_id, name, date_start, date_end, status, visibility, currency, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
).run(id, tenant.id, location.id, "Serata Smoke", now, now, "open", "PRIVATE", "EUR", now);
console.log(id);
