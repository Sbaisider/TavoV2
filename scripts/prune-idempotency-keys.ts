/**
 * Prune della tabella idempotency_keys (H2-gap, retention).
 *
 * Le righe servono solo per la finestra di dedup di una richiesta; vanno potate per
 * non crescere all'infinito. La chiusura serata già pota le righe del tenant
 * (src/services/event.service.ts); questo script è il fallback globale per cron.
 *
 * Uso:  npm run db:prune:idempotency
 * Env:  IDEMPOTENCY_TTL_HOURS   completate più vecchie di N ore (default 24)
 *       IDEMPOTENCY_STALE_MIN   in_progress orfane più vecchie di N minuti (default 5)
 */
import path from "path";
import Database from "better-sqlite3";

function getDbPath(): string {
  const url = process.env.DATABASE_URL;
  if (url?.startsWith("file:")) {
    const sub = url.slice(5).trim();
    return path.isAbsolute(sub) ? path.normalize(sub) : path.resolve(process.cwd(), sub);
  }
  const relative = (url as string) || "data/sqlite.db";
  return path.resolve(process.cwd(), relative);
}

function main(): void {
  const ttlHours = Number(process.env.IDEMPOTENCY_TTL_HOURS ?? 24);
  const staleMin = Number(process.env.IDEMPOTENCY_STALE_MIN ?? 5);
  const now = Date.now();

  const db = new Database(getDbPath());
  try {
    const hasTable = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'idempotency_keys'")
      .get();
    if (!hasTable) {
      console.log("Tabella idempotency_keys assente: niente da potare.");
      return;
    }

    const completed = db
      .prepare("DELETE FROM idempotency_keys WHERE state = 'completed' AND completed_at < ?")
      .run(now - ttlHours * 60 * 60 * 1000).changes;

    const orphans = db
      .prepare("DELETE FROM idempotency_keys WHERE state = 'in_progress' AND created_at < ?")
      .run(now - staleMin * 60 * 1000).changes;

    console.log(`Prune idempotency_keys: completate=${completed}, orfane=${orphans}`);
  } finally {
    db.close();
  }
}

main();
