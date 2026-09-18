/**
 * Step 9 — Database verification (read-only diagnostic).
 * Checks schema presence, auth/verification state, and affiliation consistency.
 *
 * Usage: pnpm run db:verify
 */
import path from "path";
import Database from "better-sqlite3";

// Reuse same path logic as src/db/index.ts (no import to avoid Next.js/singleton side effects when run from CLI)
function getDbPath(): string {
  const url = process.env.DATABASE_URL;
  if (url?.startsWith("file:")) {
    const sub = url.slice(5).trim();
    return path.isAbsolute(sub) ? path.normalize(sub) : path.resolve(process.cwd(), sub);
  }
  const relative = (url as string) || "data/sqlite.db";
  return path.resolve(process.cwd(), relative);
}

const EXPECTED_TABLES = [
  "users",
  "pending_users",
  "email_verification_tokens",
  "tenants",
  "locations",
  "memberships",
  "public_club_profiles",
  "access_requests",
  "platform_admins",
  "auth_challenges",
  "audit_log",
  "notifications",
  "pending_signups",
  "invites",
] as const;

const EXPECTED_COLUMNS: Record<string, string[]> = {
  users: ["id", "email", "password_hash", "display_name", "created_at", "email_verified_at", "disabled_at", "totp_enabled", "locked_until"],
  pending_users: ["id", "email", "password_hash", "display_name", "created_at"],
  email_verification_tokens: ["id", "pending_user_id", "token_hash", "expires_at", "used_at", "created_at"],
  access_requests: ["id", "type", "status", "requested_by_user_id", "target_tenant_id", "reviewed_at", "reviewed_by_user_id", "club_name", "created_at"],
  tenants: ["id", "name", "slug", "type", "status", "plan", "created_at"],
  memberships: ["id", "tenant_id", "user_id", "role", "scope_type", "created_at", "revoked_at"],
};

type Row = Record<string, unknown>;

function run(db: Database.Database): void {
  const dbPath = getDbPath();
  console.log("=== Step 9 — Database verification ===\n");
  console.log("DB path:", dbPath);
  console.log("");

  const issues: string[] = [];

  // --- 1. Schema: tables exist ---
  console.log("--- 1. Schema (tables) ---");
  const tableRows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[];
  const existingTables = new Set(tableRows.map((r) => r.name));
  const missingTables = EXPECTED_TABLES.filter((t) => !existingTables.has(t));
  if (missingTables.length > 0) {
    issues.push(`Missing tables: ${missingTables.join(", ")}`);
    console.log("  MISSING tables:", missingTables.join(", "));
  } else {
    console.log("  All expected tables present.");
  }
  console.log("");

  // --- 2. Schema: key columns ---
  console.log("--- 2. Schema (key columns) ---");
  for (const [table, columns] of Object.entries(EXPECTED_COLUMNS)) {
    if (!existingTables.has(table)) continue;
    const info = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    const existingCols = new Set(info.map((c) => c.name));
    const missing = columns.filter((c) => !existingCols.has(c));
    if (missing.length > 0) {
      issues.push(`Table ${table} missing columns: ${missing.join(", ")}`);
      console.log(`  ${table}: MISSING columns: ${missing.join(", ")}`);
    } else {
      console.log(`  ${table}: OK`);
    }
  }
  console.log("");

  // --- 3. Auth / verification ---
  console.log("--- 3. Auth / verification ---");
  if (existingTables.has("users")) {
    const userStats = db.prepare(
      "SELECT COUNT(*) as total, SUM(CASE WHEN email_verified_at IS NOT NULL THEN 1 ELSE 0 END) as verified FROM users"
    ).get() as { total: number; verified: number };
    console.log(`  users: total=${userStats.total}, email_verified=${userStats.verified ?? 0}`);
    if (userStats.total > 0 && userStats.verified === 0) {
      issues.push("All users have email_verified_at NULL (no verified users).");
    }
  }
  if (existingTables.has("pending_users")) {
    const pendingCount = (db.prepare("SELECT COUNT(*) as c FROM pending_users").get() as { c: number }).c;
    console.log(`  pending_users: count=${pendingCount}`);
  }
  if (existingTables.has("email_verification_tokens")) {
    const tokenRows = db.prepare("SELECT used_at, expires_at FROM email_verification_tokens").all() as { used_at: number | null; expires_at: number }[];
    const nowMs = Date.now();
    const used = tokenRows.filter((r) => r.used_at != null).length;
    const expired = tokenRows.filter((r) => r.used_at == null && r.expires_at < nowMs).length;
    const validUnused = tokenRows.filter((r) => r.used_at == null && r.expires_at >= nowMs).length;
    console.log(`  email_verification_tokens: total=${tokenRows.length}, used=${used}, expired_unused=${expired}, valid_unused=${validUnused}`);
  }
  if (existingTables.has("platform_admins")) {
    const adminCount = (db.prepare("SELECT COUNT(*) as c FROM platform_admins").get() as { c: number }).c;
    console.log(`  platform_admins: count=${adminCount}`);
  }
  if (existingTables.has("auth_challenges")) {
    const challenges = db.prepare("SELECT COUNT(*) as c FROM auth_challenges WHERE consumed_at IS NULL").get() as { c: number };
    console.log(`  auth_challenges (unconsumed): count=${challenges.c}`);
  }
  console.log("");

  // --- 4. Affiliation (access_requests + consistency) ---
  console.log("--- 4. Affiliation (access_requests) ---");
  if (existingTables.has("access_requests")) {
    const byTypeStatus = db.prepare(
      "SELECT type, status, COUNT(*) as cnt FROM access_requests GROUP BY type, status"
    ).all() as { type: string; status: string; cnt: number }[];
    console.log("  By type / status:");
    for (const r of byTypeStatus) {
      console.log(`    ${r.type} / ${r.status}: ${r.cnt}`);
    }

    const affiliateApproved = db.prepare(
      `SELECT id, requested_by_user_id, target_tenant_id, reviewed_at, reviewed_by_user_id
       FROM access_requests WHERE type = 'AFFILIATE_CLUB' AND status = 'APPROVED'`
    ).all() as { id: string; requested_by_user_id: string; target_tenant_id: string | null; reviewed_at: string | null; reviewed_by_user_id: string | null }[];

    console.log("");
    console.log("  APPROVED AFFILIATE_CLUB requests:", affiliateApproved.length);
    for (const ar of affiliateApproved) {
      const missing: string[] = [];
      if (!ar.reviewed_at) missing.push("reviewed_at");
      if (!ar.reviewed_by_user_id) missing.push("reviewed_by_user_id");
      if (!ar.target_tenant_id) missing.push("target_tenant_id");
      if (missing.length > 0) {
        issues.push(`Approved AFFILIATE_CLUB request ${ar.id}: missing ${missing.join(", ")}`);
        console.log(`    Request ${ar.id}: MISSING ${missing.join(", ")}`);
      } else {
        const tenant = db.prepare("SELECT id, name, slug FROM tenants WHERE id = ?").get(ar.target_tenant_id!) as Row | undefined;
        const membership = db.prepare(
          "SELECT id, role FROM memberships WHERE tenant_id = ? AND user_id = ? AND revoked_at IS NULL"
        ).get(ar.target_tenant_id!, ar.requested_by_user_id) as Row | undefined;
        if (!tenant) {
          issues.push(`Approved AFFILIATE_CLUB request ${ar.id}: target_tenant_id ${ar.target_tenant_id} has no tenants row`);
          console.log(`    Request ${ar.id}: tenant ${ar.target_tenant_id} NOT FOUND`);
        } else if (!membership) {
          issues.push(`Approved AFFILIATE_CLUB request ${ar.id}: no active membership for (tenant=${ar.target_tenant_id}, user=${ar.requested_by_user_id})`);
          console.log(`    Request ${ar.id}: no owner membership for user`);
        } else if (membership.role !== "owner") {
          issues.push(`Approved AFFILIATE_CLUB request ${ar.id}: membership role is '${membership.role}', expected 'owner'`);
          console.log(`    Request ${ar.id}: membership role=${membership.role} (expected owner)`);
        } else {
          console.log(`    Request ${ar.id}: OK (tenant=${tenant.name}, owner membership present)`);
        }
      }
    }
  }
  console.log("");

  // --- 5. Referential sanity (orphans) ---
  console.log("--- 5. Referential sanity ---");
  if (existingTables.has("memberships")) {
    const orphanMemberships = db.prepare(
      `SELECT m.id FROM memberships m LEFT JOIN users u ON m.user_id = u.id LEFT JOIN tenants t ON m.tenant_id = t.id
       WHERE u.id IS NULL OR t.id IS NULL`
    ).all() as Row[];
    if (orphanMemberships.length > 0) {
      issues.push(`memberships: ${orphanMemberships.length} row(s) reference missing user or tenant`);
      console.log(`  memberships: ${orphanMemberships.length} orphan(s) (missing user or tenant)`);
    } else {
      console.log("  memberships: no orphans");
    }
  }
  if (existingTables.has("access_requests")) {
    const orphanRequests = db.prepare(
      `SELECT ar.id FROM access_requests ar LEFT JOIN users u ON ar.requested_by_user_id = u.id WHERE u.id IS NULL`
    ).all() as Row[];
    if (orphanRequests.length > 0) {
      issues.push(`access_requests: ${orphanRequests.length} row(s) reference missing requested_by_user_id`);
      console.log(`  access_requests: ${orphanRequests.length} orphan(s) (missing user)`);
    } else {
      console.log("  access_requests: no orphans (requested_by_user_id)");
    }
    const approvedWithTenant = db.prepare(
      "SELECT id, target_tenant_id FROM access_requests WHERE type = 'AFFILIATE_CLUB' AND status = 'APPROVED' AND target_tenant_id IS NOT NULL"
    ).all() as { id: string; target_tenant_id: string }[];
    for (const r of approvedWithTenant) {
      const t = db.prepare("SELECT id FROM tenants WHERE id = ?").get(r.target_tenant_id) as Row | undefined;
      if (!t) {
        issues.push(`access_requests ${r.id}: target_tenant_id ${r.target_tenant_id} not in tenants`);
        console.log(`  access_requests: request ${r.id} points to missing tenant ${r.target_tenant_id}`);
      }
    }
  }
  console.log("");

  // --- 6. Duplicate detection ---
  console.log("--- 6. Duplicate detection ---");
  if (existingTables.has("users")) {
    const dupUserEmail = db.prepare("SELECT email, COUNT(*) as cnt FROM users GROUP BY email HAVING COUNT(*) > 1").all() as { email: string; cnt: number }[];
    for (const r of dupUserEmail) {
      issues.push(`users: duplicate email '${r.email}' (${r.cnt} rows)`);
      console.log(`  users.email duplicate: ${r.email} (${r.cnt} rows)`);
    }
    if (dupUserEmail.length === 0) console.log("  users.email: no duplicates");
  }
  if (existingTables.has("pending_users")) {
    const dupPendingEmail = db.prepare("SELECT email, COUNT(*) as cnt FROM pending_users GROUP BY email HAVING COUNT(*) > 1").all() as { email: string; cnt: number }[];
    for (const r of dupPendingEmail) {
      issues.push(`pending_users: duplicate email '${r.email}' (${r.cnt} rows)`);
      console.log(`  pending_users.email duplicate: ${r.email} (${r.cnt} rows)`);
    }
    if (dupPendingEmail.length === 0) console.log("  pending_users.email: no duplicates");
  }
  if (existingTables.has("users") && existingTables.has("pending_users")) {
    const sameEmail = db.prepare(
      "SELECT u.email FROM users u INNER JOIN pending_users p ON u.email = p.email"
    ).all() as { email: string }[];
    for (const r of sameEmail) {
      issues.push(`Email '${r.email}' exists in both users and pending_users`);
      console.log(`  email in both users and pending_users: ${r.email}`);
    }
    if (sameEmail.length === 0) console.log("  users vs pending_users: no overlapping email");
  }
  if (existingTables.has("tenants")) {
    const dupSlug = db.prepare("SELECT slug, COUNT(*) as cnt FROM tenants GROUP BY slug HAVING COUNT(*) > 1").all() as { slug: string; cnt: number }[];
    for (const r of dupSlug) {
      issues.push(`tenants: duplicate slug '${r.slug}' (${r.cnt} rows)`);
      console.log(`  tenants.slug duplicate: ${r.slug} (${r.cnt} rows)`);
    }
    if (dupSlug.length === 0) console.log("  tenants.slug: no duplicates");
  }
  if (existingTables.has("memberships")) {
    const dupActiveMembership = db.prepare(
      `SELECT tenant_id, user_id, role, COUNT(*) as cnt FROM memberships WHERE revoked_at IS NULL
       GROUP BY tenant_id, user_id, role HAVING COUNT(*) > 1`
    ).all() as { tenant_id: string; user_id: string; role: string; cnt: number }[];
    for (const r of dupActiveMembership) {
      issues.push(`memberships: duplicate active (tenant_id=${r.tenant_id}, user_id=${r.user_id}, role=${r.role}) (${r.cnt} rows)`);
      console.log(`  memberships duplicate active: tenant=${r.tenant_id} user=${r.user_id} role=${r.role} (${r.cnt} rows)`);
    }
    if (dupActiveMembership.length === 0) console.log("  memberships (active): no duplicate (tenant_id, user_id, role)");
  }
  if (existingTables.has("access_requests")) {
    const dupPendingRequest = db.prepare(
      `SELECT requested_by_user_id, type, COUNT(*) as cnt FROM access_requests WHERE status = 'PENDING'
       GROUP BY requested_by_user_id, type HAVING COUNT(*) > 1`
    ).all() as { requested_by_user_id: string; type: string; cnt: number }[];
    for (const r of dupPendingRequest) {
      issues.push(`access_requests: duplicate PENDING (requested_by_user_id=${r.requested_by_user_id}, type=${r.type}) (${r.cnt} rows)`);
      console.log(`  access_requests duplicate PENDING: user=${r.requested_by_user_id} type=${r.type} (${r.cnt} rows)`);
    }
    if (dupPendingRequest.length === 0) console.log("  access_requests (PENDING): no duplicate (requested_by_user_id, type)");
  }
  console.log("");

  // --- 7. Orphan email_verification_tokens ---
  console.log("--- 7. Orphan email_verification_tokens ---");
  if (existingTables.has("email_verification_tokens") && existingTables.has("pending_users")) {
    const orphanTokens = db.prepare(
      `SELECT t.id as token_id, t.pending_user_id FROM email_verification_tokens t
       LEFT JOIN pending_users p ON t.pending_user_id = p.id WHERE p.id IS NULL`
    ).all() as { token_id: string; pending_user_id: string }[];
    for (const r of orphanTokens) {
      issues.push(`email_verification_tokens: token ${r.token_id} references missing pending_user_id ${r.pending_user_id}`);
      console.log(`  orphan token: id=${r.token_id} pending_user_id=${r.pending_user_id}`);
    }
    if (orphanTokens.length === 0) console.log("  email_verification_tokens: no orphans (pending_user_id)");
  }
  console.log("");

  // --- 8. Invalid enum / status ---
  console.log("--- 8. Invalid enum / status ---");
  const ACCESS_REQUEST_TYPES = new Set(["AFFILIATE_CLUB", "JOIN_CLUB"]);
  const ACCESS_REQUEST_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]);
  const MEMBERSHIP_ROLES = new Set(["owner", "admin", "manager", "staff", "cambusa", "pr", "customer"]);
  const TENANT_TYPES = new Set(["club", "personal"]);
  const TENANT_STATUSES = new Set(["active", "suspended"]);

  if (existingTables.has("access_requests")) {
    const rows = db.prepare("SELECT id, type, status FROM access_requests").all() as { id: string; type: string; status: string }[];
    for (const r of rows) {
      if (!ACCESS_REQUEST_TYPES.has(r.type)) {
        issues.push(`access_requests ${r.id}: invalid type '${r.type}'`);
        console.log(`  access_requests ${r.id}: invalid type '${r.type}'`);
      }
      if (!ACCESS_REQUEST_STATUSES.has(r.status)) {
        issues.push(`access_requests ${r.id}: invalid status '${r.status}'`);
        console.log(`  access_requests ${r.id}: invalid status '${r.status}'`);
      }
    }
    const invalidTypeCount = rows.filter((r) => !ACCESS_REQUEST_TYPES.has(r.type)).length;
    const invalidStatusCount = rows.filter((r) => !ACCESS_REQUEST_STATUSES.has(r.status)).length;
    if (invalidTypeCount === 0 && invalidStatusCount === 0) console.log("  access_requests type/status: all valid");
  }
  if (existingTables.has("memberships")) {
    const membershipRows = db.prepare("SELECT id, tenant_id, user_id, role FROM memberships").all() as { id: string; tenant_id: string; user_id: string; role: string }[];
    for (const r of membershipRows) {
      if (!MEMBERSHIP_ROLES.has(r.role)) {
        issues.push(`memberships ${r.id}: invalid role '${r.role}'`);
        console.log(`  memberships ${r.id}: invalid role '${r.role}'`);
      }
    }
    const invalidRoleCount = membershipRows.filter((r) => !MEMBERSHIP_ROLES.has(r.role)).length;
    if (invalidRoleCount === 0) console.log("  memberships.role: all valid");
  }
  if (existingTables.has("tenants")) {
    const tenantRows = db.prepare("SELECT id, name, type, status FROM tenants").all() as { id: string; name: string; type: string; status: string }[];
    for (const t of tenantRows) {
      if (!TENANT_TYPES.has(t.type)) {
        issues.push(`tenants ${t.id}: invalid type '${t.type}'`);
        console.log(`  tenants ${t.id}: invalid type '${t.type}'`);
      }
      if (!TENANT_STATUSES.has(t.status)) {
        issues.push(`tenants ${t.id}: invalid status '${t.status}'`);
        console.log(`  tenants ${t.id}: invalid status '${t.status}'`);
      }
    }
    const invalidTenantTypeCount = tenantRows.filter((t) => !TENANT_TYPES.has(t.type)).length;
    const invalidTenantStatusCount = tenantRows.filter((t) => !TENANT_STATUSES.has(t.status)).length;
    if (invalidTenantTypeCount === 0 && invalidTenantStatusCount === 0) console.log("  tenants type/status: all valid");
  }
  console.log("");

  // --- 9. One open event per tenant ---
  console.log("--- 9. One open event per tenant ---");
  if (existingTables.has("events")) {
    const tenantsWithMultipleOpen = db.prepare(
      `SELECT tenant_id, COUNT(*) as open_count FROM events WHERE status = 'open' GROUP BY tenant_id HAVING open_count > 1`
    ).all() as { tenant_id: string; open_count: number }[];
    if (tenantsWithMultipleOpen.length > 0) {
      for (const r of tenantsWithMultipleOpen) {
        issues.push(`events: tenant ${r.tenant_id} has ${r.open_count} open events (at most one allowed)`);
        console.log(`  tenant ${r.tenant_id}: ${r.open_count} open events (VIOLATION)`);
      }
    } else {
      const openCount = (db.prepare("SELECT COUNT(*) as c FROM events WHERE status = 'open'").get() as { c: number }).c;
      console.log(`  events: one-open-per-tenant invariant OK (${openCount} open event(s) total)`);
    }
  }
  console.log("");

  // --- Entitlement (TS-1.1) ---
  console.log("=== Entitlement (TS-1.1) ===");
  {
    const hasTables = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='tenant_modules'")
      .get();
    if (!hasTables) {
      issues.push("entitlement: tabella tenant_modules assente (migrazione 0001 non applicata)");
      console.log("  tenant_modules mancante (VIOLATION)");
    } else {
      const clubsWithoutModule = db
        .prepare(
          `SELECT t.id, t.slug FROM tenants t
           WHERE t.type = 'club'
             AND NOT EXISTS (
               SELECT 1 FROM tenant_modules tm
               WHERE tm.tenant_id = t.id AND tm.module_key = 'club'
                 AND tm.status IN ('active','trial') AND tm.deleted_at IS NULL
             )`
        )
        .all() as { id: string; slug: string }[];
      for (const r of clubsWithoutModule) {
        issues.push(`entitlement: tenant club ${r.slug} senza modulo club attivo`);
        console.log(`  tenant ${r.slug}: modulo club NON attivo (VIOLATION)`);
      }
      const pilotFeatures = db
        .prepare(
          `SELECT pf.feature_key FROM plan_features pf
           JOIN plans p ON p.id = pf.plan_id
           WHERE p.code = 'pilot' AND pf.enabled = 1 AND pf.deleted_at IS NULL`
        )
        .all() as { feature_key: string }[];
      const keys = new Set(pilotFeatures.map((f) => f.feature_key));
      for (const required of ["club.floorplan", "club.ocr_bolle"]) {
        if (!keys.has(required)) {
          issues.push(`entitlement: feature ${required} non abilitata nel piano pilot`);
          console.log(`  piano pilot: feature ${required} mancante (VIOLATION)`);
        }
      }
      if (clubsWithoutModule.length === 0 && keys.has("club.floorplan") && keys.has("club.ocr_bolle")) {
        const clubCount = (db.prepare("SELECT COUNT(*) c FROM tenants WHERE type='club'").get() as { c: number }).c;
        console.log(`  entitlement OK: ${clubCount} tenant club con modulo attivo; piano pilot completo`);
      }
    }
  }
  console.log("");

  // --- Summary ---
  console.log("=== Summary ===");
  if (issues.length === 0) {
    console.log("No issues found. Database verification PASSED.");
  } else {
    console.log("Issues found:");
    issues.forEach((i) => console.log("  -", i));
    console.log("");
    console.log("Database verification reported issues (see above). Fix or investigate as needed.");
  }
}

function main(): void {
  const dbPath = getDbPath();
  let db: Database.Database;
  try {
    db = new Database(dbPath, { readonly: true });
  } catch (err) {
    console.error("Could not open database at", dbPath, err);
    process.exit(1);
  }
  try {
    run(db);
  } finally {
    db.close();
  }
}

main();
