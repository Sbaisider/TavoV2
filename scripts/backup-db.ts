/**
 * H4 — Backup del database SQLite.
 *
 * Copia online (WAL-safe) del file DB tramite l'API `.backup()` di better-sqlite3:
 * produce uno snapshot consistente anche con scritture in corso, senza dover fermare
 * l'app. Il nome porta un timestamp ISO; i backup vecchi oltre la soglia di retention
 * vengono potati.
 *
 * Uso:  npm run db:backup
 * Env:  BACKUP_DIR  (default <dir del db>/backups)
 *       BACKUP_KEEP (quanti backup conservare, default 14)
 */
import path from "path";
import fs from "fs";
import Database from "better-sqlite3";

// Stessa logica di risoluzione path di src/db/index.ts (duplicata per evitare gli
// effetti collaterali del singleton/Next quando lo script gira da CLI).
function getDbPath(): string {
  const url = process.env.DATABASE_URL;
  if (url?.startsWith("file:")) {
    const sub = url.slice(5).trim();
    return path.isAbsolute(sub) ? path.normalize(sub) : path.resolve(process.cwd(), sub);
  }
  const relative = (url as string) || "data/sqlite.db";
  return path.resolve(process.cwd(), relative);
}

function timestamp(): string {
  // 2026-06-13T18-22-05-123Z → safe per nome file su tutti gli OS.
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function main(): Promise<void> {
  const src = getDbPath();
  if (!fs.existsSync(src)) {
    console.error("Database non trovato:", src);
    process.exit(1);
  }

  const backupDir = process.env.BACKUP_DIR
    ? path.resolve(process.cwd(), process.env.BACKUP_DIR)
    : path.resolve(path.dirname(src), "backups");
  fs.mkdirSync(backupDir, { recursive: true });

  const dest = path.join(backupDir, `sqlite-${timestamp()}.db`);

  const db = new Database(src, { readonly: true });
  try {
    await db.backup(dest);
  } finally {
    db.close();
  }
  const sizeKb = Math.round(fs.statSync(dest).size / 1024);
  console.log(`Backup scritto: ${dest} (${sizeKb} KB)`);

  // Retention: tieni i più recenti, elimina gli altri.
  const keep = Number(process.env.BACKUP_KEEP ?? 14);
  if (Number.isFinite(keep) && keep > 0) {
    const backups = fs
      .readdirSync(backupDir)
      .filter((f) => /^sqlite-.*\.db$/.test(f))
      .sort()
      .reverse();
    for (const f of backups.slice(keep)) {
      fs.rmSync(path.join(backupDir, f));
      console.log("Backup vecchio eliminato:", f);
    }
  }
}

main().catch((err) => {
  console.error("Backup fallito:", err);
  process.exit(1);
});
