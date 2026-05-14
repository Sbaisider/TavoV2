/**
 * Wipe discoteche affiliate: cancella TUTTI i tenant che rappresentano
 * club/discoteche, lasciando intatti i "Personal Workspace" (slug `u-<uuid>`)
 * generati automaticamente per ogni utente.
 *
 * USAGE:
 *   npx tsx scripts/wipe-discoteche.ts            # dry-run (mostra cosa farebbe)
 *   npx tsx scripts/wipe-discoteche.ts --confirm  # esegue davvero
 *
 * STRATEGIA:
 *   1. Backup automatico del file .db prima di toccare nulla.
 *   2. Discovery automatica: legge PRAGMA foreign_key_list per trovare TUTTE le
 *      tabelle con FK su `tenants`. Niente lista hardcoded.
 *   3. Per ogni tabella dipendente:
 *      - se la FK è NOT NULL → DELETE delle righe che puntano ai tenant target
 *      - se la FK è nullable → UPDATE SET col = NULL (preserva la riga)
 *   4. Cancella i tenant target.
 *   5. Tutto in singola transaction. Foreign keys ON.
 *
 * Prima di lanciare: fermare il server `npm run dev` (better-sqlite3 acquisisce
 * lock esclusivo durante le transaction).
 */
import path from "path";
import fs from "fs";
import Database from "better-sqlite3";

function getDbPath(): string {
  const url = process.env.DATABASE_URL;
  if (url?.startsWith("file:")) {
    const sub = url.slice(5).trim();
    return path.isAbsolute(sub) ? path.normalize(sub) : path.resolve(process.cwd(), sub);
  }
  const relative = (url as string) || "data/sqlite.db";
  return path.isAbsolute(relative) ? path.normalize(relative) : path.resolve(process.cwd(), relative);
}

type FkInfo = {
  table: string;
  fromCol: string;
  notNull: boolean;
};

function main() {
  const args = process.argv.slice(2);
  const confirm = args.includes("--confirm");
  const dbPath = getDbPath();

  if (!fs.existsSync(dbPath)) {
    console.error(`[wipe-discoteche] DB non trovato a ${dbPath}`);
    process.exit(1);
  }

  console.log(`[wipe-discoteche] DB: ${dbPath}`);
  console.log(`[wipe-discoteche] mode: ${confirm ? "EXECUTE (--confirm)" : "DRY-RUN"}`);

  // Backup se eseguiamo davvero
  if (confirm) {
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const backup = `${dbPath}.before-wipe-discoteche-${ts}.bak`;
    fs.copyFileSync(dbPath, backup);
    console.log(`[wipe-discoteche] backup creato: ${backup}`);
  }

  const db = new Database(dbPath);
  db.pragma("foreign_keys = ON");

  // 1) Identifica i tenant da eliminare (tutti tranne i Personal Workspace)
  const targets = db
    .prepare("SELECT id, name, slug FROM tenants WHERE slug NOT LIKE 'u-%' ORDER BY name")
    .all() as Array<{ id: string; name: string; slug: string }>;

  console.log(`\n[wipe-discoteche] Discoteche da eliminare: ${targets.length}`);
  for (const t of targets) {
    console.log(`  - ${t.name} (slug=${t.slug})`);
  }

  if (targets.length === 0) {
    console.log("\n[wipe-discoteche] Nessuna discoteca da eliminare. Esco.");
    db.close();
    return;
  }

  const targetIds = targets.map((t) => t.id);
  const placeholders = targetIds.map(() => "?").join(",");

  // 2) Discovery FK su tenants — leggo tutte le tabelle del DB e i loro FK
  const allTables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .all() as Array<{ name: string }>;

  const fkOnTenants: FkInfo[] = [];
  for (const { name: table } of allTables) {
    const fks = db.prepare(`PRAGMA foreign_key_list(${table})`).all() as Array<{
      table: string;
      from: string;
      to: string;
    }>;
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
      name: string;
      notnull: number;
    }>;
    for (const fk of fks) {
      if (fk.table === "tenants") {
        const colInfo = cols.find((c) => c.name === fk.from);
        fkOnTenants.push({
          table,
          fromCol: fk.from,
          notNull: colInfo?.notnull === 1,
        });
      }
    }
  }

  console.log(`\n[wipe-discoteche] FK su 'tenants' trovate: ${fkOnTenants.length}`);
  for (const fk of fkOnTenants) {
    console.log(`  - ${fk.table}.${fk.fromCol} ${fk.notNull ? "NOT NULL → DELETE" : "nullable → UPDATE NULL"}`);
  }

  // 3) Anteprima conteggi per ogni dipendenza
  console.log(`\n[wipe-discoteche] Anteprima impatto:`);
  let totalDelete = 0;
  let totalNullify = 0;
  for (const fk of fkOnTenants) {
    const count = (
      db.prepare(`SELECT COUNT(*) as n FROM ${fk.table} WHERE ${fk.fromCol} IN (${placeholders})`).get(...targetIds) as { n: number }
    ).n;
    if (count === 0) continue;
    if (fk.notNull) totalDelete += count;
    else totalNullify += count;
    console.log(`  ${fk.table}: ${count} righe (${fk.notNull ? "delete" : "nullify"})`);
  }
  console.log(`  TOTALE: ${totalDelete} righe da eliminare + ${totalNullify} righe da nullificare`);
  console.log(`  tenants: ${targets.length} da eliminare`);

  if (!confirm) {
    console.log("\n[wipe-discoteche] DRY-RUN — non ho toccato nulla. Per eseguire: --confirm");
    db.close();
    return;
  }

  // 4) Execute in transaction
  // defer_foreign_keys = ON rimanda i check FK fino al COMMIT, così l'ordine dei
  // DELETE non importa — basta che a fine transazione lo stato sia coerente.
  // Questo gestisce automaticamente FK incrociate tra le tabelle dipendenti
  // (es. events → formats, venue_tables → locations).
  const txn = db.transaction(() => {
    db.pragma("defer_foreign_keys = ON");
    for (const fk of fkOnTenants) {
      if (fk.notNull) {
        const stmt = db.prepare(`DELETE FROM ${fk.table} WHERE ${fk.fromCol} IN (${placeholders})`);
        const r = stmt.run(...targetIds);
        if (r.changes > 0) console.log(`  ${fk.table}: -${r.changes}`);
      } else {
        const stmt = db.prepare(`UPDATE ${fk.table} SET ${fk.fromCol} = NULL WHERE ${fk.fromCol} IN (${placeholders})`);
        const r = stmt.run(...targetIds);
        if (r.changes > 0) console.log(`  ${fk.table} (nullify): ~${r.changes}`);
      }
    }
    const r = db.prepare(`DELETE FROM tenants WHERE id IN (${placeholders})`).run(...targetIds);
    console.log(`  tenants: -${r.changes}`);
  });

  console.log(`\n[wipe-discoteche] Eseguo transaction...`);
  txn();
  console.log(`[wipe-discoteche] OK`);

  // 5) Verifica finale
  console.log(`\n[wipe-discoteche] Stato finale:`);
  const finalTenants = db.prepare("SELECT name, slug FROM tenants").all() as Array<{ name: string; slug: string }>;
  console.log(`  tenants rimasti: ${finalTenants.length}`);
  for (const t of finalTenants) {
    console.log(`    - ${t.name} (slug=${t.slug})`);
  }
  for (const tab of ["locations", "memberships", "public_club_profiles", "events", "formats", "floorplans"]) {
    try {
      const n = (db.prepare(`SELECT COUNT(*) as n FROM ${tab}`).get() as { n: number }).n;
      console.log(`  ${tab}: ${n}`);
    } catch {}
  }

  db.close();
}

try {
  main();
} catch (err) {
  console.error("[wipe-discoteche] ERRORE:", err);
  process.exit(1);
}
