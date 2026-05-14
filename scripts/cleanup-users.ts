/**
 * Cleanup utenti: cancella tutti gli utenti tranne una whitelist di email.
 *
 * USAGE:
 *   npx tsx scripts/cleanup-users.ts                    # dry-run
 *   npx tsx scripts/cleanup-users.ts --confirm          # esegue davvero
 *
 * Whitelist (utenti da MANTENERE):
 *   - adminsupremo@gmail.com
 *   - christianvito06@gmail.com
 *   - omarssbai@gmail.com
 *
 * STRATEGIA:
 *   1. Discovery automatica: legge dal DB (PRAGMA foreign_key_list) TUTTE le FK
 *      che puntano a users.id. Niente lista manuale da mantenere.
 *   2. Per ogni FK trovata, controlla se la colonna è NOT NULL:
 *      - NOT NULL → DELETE delle righe che referenziano utenti da cancellare
 *      - nullable → UPDATE ... SET col = NULL (preserva riga storica)
 *   3. Cancella i users.
 *   4. Cancella i pending_users con stessa email + relativi token verifica.
 *   5. Cleanup tenant personali orfani.
 *
 * Tutto in singola transaction.
 */
import path from "path";
import Database from "better-sqlite3";

const WHITELIST_EMAILS = [
  "adminsupremo@gmail.com",
  "christianvito06@gmail.com",
  "omarssbai@gmail.com",
];

function getDbPath(): string {
  const url = process.env.DATABASE_URL;
  if (url?.startsWith("file:")) {
    const sub = url.slice(5).trim();
    return path.isAbsolute(sub) ? path.normalize(sub) : path.resolve(process.cwd(), sub);
  }
  const relative = (url as string) || "data/sqlite.db";
  return path.resolve(process.cwd(), relative);
}

type FkRef = {
  table: string;
  column: string;
  notNull: boolean;
};

function main() {
  const confirm = process.argv.includes("--confirm");
  const dbPath = getDbPath();
  console.log("[cleanup-users] DB path:", dbPath);
  console.log("[cleanup-users] Mode:", confirm ? "EXECUTE (--confirm)" : "DRY-RUN");
  console.log("[cleanup-users] Whitelist:", WHITELIST_EMAILS.join(", "));

  const db = new Database(dbPath);
  db.pragma("foreign_keys = ON");

  try {
    /* ============================================================
     * 1. Chi resta e chi va via
     * ============================================================ */
    const allUsers = db
      .prepare(`SELECT id, email, display_name FROM users ORDER BY email`)
      .all() as Array<{ id: string; email: string; display_name: string }>;

    const toKeep = allUsers.filter((u) => WHITELIST_EMAILS.includes(u.email.toLowerCase()));
    const toDelete = allUsers.filter((u) => !WHITELIST_EMAILS.includes(u.email.toLowerCase()));

    console.log(`\n[cleanup-users] Totali nel DB: ${allUsers.length}`);
    console.log(`[cleanup-users] Da mantenere: ${toKeep.length}`);
    for (const u of toKeep) console.log(`   ✓ ${u.email}  (${u.display_name})  id=${u.id}`);
    console.log(`\n[cleanup-users] Da CANCELLARE: ${toDelete.length}`);
    for (const u of toDelete) console.log(`   ✗ ${u.email}  (${u.display_name})  id=${u.id}`);

    if (toDelete.length === 0) {
      console.log("\n[cleanup-users] Niente da cancellare. Esco.");
      return;
    }

    const idsToDelete = toDelete.map((u) => u.id);
    const idPlaceholders = idsToDelete.map(() => "?").join(",");
    const emailsToDelete = toDelete.map((u) => u.email.toLowerCase());
    const emailPlaceholders = emailsToDelete.map(() => "?").join(",");

    /* ============================================================
     * 2. Discovery: tutte le FK che puntano a users.id
     * ============================================================ */
    const allTables = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`,
      )
      .all() as Array<{ name: string }>;

    const fkRefs: FkRef[] = [];
    for (const t of allTables) {
      // PRAGMA foreign_key_list ritorna: id, seq, table (target), from, to, on_update, on_delete, match
      const fks = db
        .prepare(`PRAGMA foreign_key_list(${t.name})`)
        .all() as Array<{ table: string; from: string }>;
      for (const fk of fks) {
        if (fk.table === "users") {
          // Verifica se la colonna è NOT NULL (PRAGMA table_info: notnull = 1 se NOT NULL)
          const cols = db.prepare(`PRAGMA table_info(${t.name})`).all() as Array<{
            name: string;
            notnull: number;
          }>;
          const col = cols.find((c) => c.name === fk.from);
          fkRefs.push({
            table: t.name,
            column: fk.from,
            notNull: col?.notnull === 1,
          });
        }
      }
    }

    console.log(`\n[cleanup-users] FK che puntano a users.id (trovate automaticamente nel DB): ${fkRefs.length}`);
    for (const f of fkRefs) {
      const action = f.notNull ? "DELETE" : "SET NULL";
      console.log(`   - ${f.table}.${f.column}  (${f.notNull ? "NOT NULL" : "nullable"} → ${action})`);
    }

    /* ============================================================
     * 3. Counts pre-azione
     * ============================================================ */
    console.log(`\n[cleanup-users] Righe da rimuovere/azzerare per tabella:`);
    let totalDelete = 0;
    let totalUpdate = 0;
    for (const fk of fkRefs) {
      const row = db
        .prepare(
          `SELECT COUNT(*) AS c FROM "${fk.table}" WHERE "${fk.column}" IN (${idPlaceholders})`,
        )
        .get(...idsToDelete) as { c: number };
      const action = fk.notNull ? "DELETE" : "UPDATE→NULL";
      console.log(`   - ${fk.table}.${fk.column}: ${row.c}  [${action}]`);
      if (fk.notNull) totalDelete += row.c;
      else totalUpdate += row.c;
    }
    console.log(`   TOTALE: ${totalDelete} righe da cancellare + ${totalUpdate} righe da azzerare`);

    const pendingCount =
      emailsToDelete.length > 0
        ? (
            db
              .prepare(
                `SELECT COUNT(*) AS c FROM pending_users WHERE LOWER(email) IN (${emailPlaceholders})`,
              )
              .get(...emailsToDelete) as { c: number }
          ).c
        : 0;
    console.log(`   - pending_users (stessa email): ${pendingCount}`);

    /* ============================================================
     * 4. Safety check: platform admin rimanenti
     * ============================================================ */
    const totalAdmins = (
      db.prepare(`SELECT COUNT(*) AS c FROM platform_admins`).get() as { c: number }
    ).c;
    const adminsToDeleteCount = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM platform_admins WHERE user_id IN (${idPlaceholders})`,
        )
        .get(...idsToDelete) as { c: number }
    ).c;
    const remainingAdmins = totalAdmins - adminsToDeleteCount;
    console.log(
      `\n[cleanup-users] Platform admins — totali: ${totalAdmins}, da cancellare: ${adminsToDeleteCount}, resteranno: ${remainingAdmins}`,
    );
    if (remainingAdmins === 0) {
      console.warn(
        "[cleanup-users] ⚠️  ATTENZIONE: dopo la cancellazione NON resterebbe nessun platform admin. " +
          "Promuovi prima uno dei 3 utenti della whitelist con scripts/make-platform-admin.ts.",
      );
    }

    if (!confirm) {
      console.log(
        "\n[cleanup-users] DRY-RUN: niente cancellato. Lancia di nuovo con --confirm per eseguire.",
      );
      return;
    }

    /* ============================================================
     * 5. Esegui in transaction
     * ============================================================ */
    const txn = db.transaction(() => {
      console.log("\n[cleanup-users] Avvio transaction…");

      // 5a. Prima le foglie (FK NOT NULL → DELETE) escludendo memberships
      //     che è una tabella "core" (la facciamo per ultima fra le dependent).
      const deletes = fkRefs.filter((f) => f.notNull && f.table !== "memberships");
      const updates = fkRefs.filter((f) => !f.notNull);
      const memberships = fkRefs.filter((f) => f.notNull && f.table === "memberships");

      for (const fk of deletes) {
        const res = db
          .prepare(
            `DELETE FROM "${fk.table}" WHERE "${fk.column}" IN (${idPlaceholders})`,
          )
          .run(...idsToDelete);
        console.log(`   DELETE FROM ${fk.table} (${fk.column}) → ${res.changes} righe`);
      }

      // 5b. SET NULL per le nullable
      for (const fk of updates) {
        const res = db
          .prepare(
            `UPDATE "${fk.table}" SET "${fk.column}" = NULL WHERE "${fk.column}" IN (${idPlaceholders})`,
          )
          .run(...idsToDelete);
        console.log(`   UPDATE ${fk.table} SET ${fk.column}=NULL → ${res.changes} righe`);
      }

      // 5c. memberships (per ultima fra le dependent, prima di users)
      for (const fk of memberships) {
        const res = db
          .prepare(
            `DELETE FROM "${fk.table}" WHERE "${fk.column}" IN (${idPlaceholders})`,
          )
          .run(...idsToDelete);
        console.log(`   DELETE FROM ${fk.table} (${fk.column}) → ${res.changes} righe`);
      }

      // 5d. pending_users (e relativi email_verification_tokens)
      if (emailsToDelete.length > 0) {
        const pendingIdsRows = db
          .prepare(
            `SELECT id FROM pending_users WHERE LOWER(email) IN (${emailPlaceholders})`,
          )
          .all(...emailsToDelete) as Array<{ id: string }>;
        const pendingIds = pendingIdsRows.map((r) => r.id);
        if (pendingIds.length > 0) {
          const pendingPlaceholders = pendingIds.map(() => "?").join(",");
          const tokRes = db
            .prepare(
              `DELETE FROM email_verification_tokens WHERE pending_user_id IN (${pendingPlaceholders})`,
            )
            .run(...pendingIds);
          console.log(`   DELETE FROM email_verification_tokens (pending) → ${tokRes.changes} righe`);
          const pendRes = db
            .prepare(`DELETE FROM pending_users WHERE id IN (${pendingPlaceholders})`)
            .run(...pendingIds);
          console.log(`   DELETE FROM pending_users → ${pendRes.changes} righe`);
        }
      }

      // 5e. users finalmente
      const usersRes = db
        .prepare(`DELETE FROM users WHERE id IN (${idPlaceholders})`)
        .run(...idsToDelete);
      console.log(`   DELETE FROM users → ${usersRes.changes} righe`);

      // 5f. Tenant personali orfani
      const orphanTenants = db
        .prepare(
          `SELECT t.id, t.slug, t.name
           FROM tenants t
           WHERE t.type = 'personal'
             AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = t.id)`,
        )
        .all() as Array<{ id: string; slug: string; name: string }>;
      if (orphanTenants.length > 0) {
        const orphanIds = orphanTenants.map((t) => t.id);
        const orphanPlaceholders = orphanIds.map(() => "?").join(",");
        const tenRes = db
          .prepare(`DELETE FROM tenants WHERE id IN (${orphanPlaceholders})`)
          .run(...orphanIds);
        console.log(`   DELETE FROM tenants (personal orfani) → ${tenRes.changes} righe`);
      }

      console.log("[cleanup-users] Transaction completata.");
    });

    txn();

    /* ============================================================
     * 6. Report finale
     * ============================================================ */
    const remaining = (db.prepare(`SELECT COUNT(*) AS c FROM users`).get() as { c: number }).c;
    console.log(`\n[cleanup-users] Utenti rimanenti nel DB: ${remaining}`);
    const final = db
      .prepare(`SELECT email, display_name FROM users ORDER BY email`)
      .all() as Array<{ email: string; display_name: string }>;
    for (const u of final) console.log(`   ✓ ${u.email} (${u.display_name})`);
  } finally {
    db.close();
  }
}

main();
