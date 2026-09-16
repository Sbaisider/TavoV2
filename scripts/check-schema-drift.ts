/**
 * TS-0.2 — Controllo di drift tra migrazioni e schema Drizzle.
 *
 * `drizzle-kit check` (0.28.x) verifica solo la storia delle migrazioni e NON
 * confronta `schema.ts` con il database. Questo script lo fa davvero:
 *
 *   1. costruisce un DB temporaneo applicando le migrazioni di `drizzle/`
 *      (stessa logica di `pnpm db:migrate`);
 *   2. costruisce un secondo DB temporaneo con `drizzle-kit push` a partire da
 *      `src/db/schema.ts`;
 *   3. confronta i due schemi letti da `sqlite_master` e dai PRAGMA
 *      (tabelle, colonne, indici anche parziali, CHECK normalizzati, FK)
 *      e fallisce su qualunque differenza.
 *
 * Con `--schema-vs <file.db>` confronta invece lo schema dichiarato (push)
 * con un database esistente (per esempio `data/sqlite.db`): utile per
 * verificare l'allineamento di schema.ts al DB reale prima di una baseline.
 *
 * Uso:
 *   pnpm exec tsx scripts/check-schema-drift.ts
 *   pnpm exec tsx scripts/check-schema-drift.ts --schema-vs data/sqlite.db
 */
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";

type ColumnInfo = {
  name: string;
  type: string;
  notNull: boolean;
  dflt: string | null;
  pk: boolean;
};
type IndexInfo = { name: string; columns: string[]; where: string | null };
type TableSchema = {
  columns: Map<string, ColumnInfo>;
  /** Indici NON unique espliciti, per nome. */
  indexes: Map<string, IndexInfo>;
  /**
   * Vincoli di unicità come insiemi `colonne|where`, indipendenti dal nome e
   * dall'origine: una colonna UNIQUE inline produce un autoindex, drizzle-kit
   * push produce un CREATE UNIQUE INDEX esplicito — semanticamente uguali.
   */
  uniques: string[];
  checks: string[];
  fks: string[];
};

/**
 * Normalizza SQL per il confronto: via apici/backtick, spazi collassati,
 * lowercase, booleani come 0/1 e — se noto — il prefisso `tabella.` che
 * drizzle-kit emette nelle espressioni CHECK/WHERE.
 */
function normalizeSql(sqlText: string, tableName?: string): string {
  let s = sqlText
    .replace(/[`"]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\bfalse\b/g, "0")
    .replace(/\btrue\b/g, "1");
  if (tableName) {
    s = s.replace(new RegExp(`\\b${tableName.toLowerCase()}\\.`, "g"), "");
  }
  return s;
}

/** Estrae le espressioni CHECK dal CREATE TABLE, ignorando i nomi dei constraint. */
function extractChecks(createSql: string, tableName: string): string[] {
  const noNames = createSql.replace(/CONSTRAINT\s+(`[^`]+`|"[^"]+"|\w+)\s+CHECK/gi, "CHECK");
  const checks: string[] = [];
  const re = /CHECK\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(noNames)) !== null) {
    // Bilancia le parentesi a partire dalla ( dopo CHECK.
    let depth = 0;
    let end = -1;
    for (let i = m.index + m[0].length - 1; i < noNames.length; i++) {
      if (noNames[i] === "(") depth += 1;
      else if (noNames[i] === ")") {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end > 0) checks.push(normalizeSql(noNames.slice(m.index + m[0].length, end), tableName));
  }
  return checks.sort();
}

function readSchema(dbPath: string): Map<string, TableSchema> {
  const db = new Database(dbPath, { readonly: true });
  const out = new Map<string, TableSchema>();
  const tables = db
    .prepare(
      `SELECT name, sql FROM sqlite_master WHERE type='table'
       AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_\\_drizzle%' ESCAPE '\\'`
    )
    .all() as { name: string; sql: string }[];
  for (const t of tables) {
    const columns = new Map<string, ColumnInfo>();
    const cols = db.prepare(`PRAGMA table_info(${JSON.stringify(t.name)})`).all() as {
      name: string;
      type: string;
      notnull: number;
      dflt_value: string | null;
      pk: number;
    }[];
    for (const c of cols) {
      columns.set(c.name, {
        name: c.name,
        type: c.type.toUpperCase(),
        notNull: Boolean(c.notnull),
        dflt: c.dflt_value === null ? null : normalizeSql(String(c.dflt_value)),
        pk: c.pk > 0,
      });
    }
    const indexes = new Map<string, IndexInfo>();
    const uniques: string[] = [];
    const idxList = db.prepare(`PRAGMA index_list(${JSON.stringify(t.name)})`).all() as {
      name: string;
      unique: number;
      origin: string;
      partial: number;
    }[];
    for (const idx of idxList) {
      if (idx.origin === "pk") continue;
      const info = db.prepare(`PRAGMA index_info(${JSON.stringify(idx.name)})`).all() as {
        name: string | null;
      }[];
      const columns = info.map((c) => c.name ?? "<expr>");
      const row = db
        .prepare(`SELECT sql FROM sqlite_master WHERE type='index' AND name = ?`)
        .get(idx.name) as { sql: string | null } | undefined;
      const whereMatch = row?.sql ? /\bWHERE\b([\s\S]+)$/i.exec(row.sql) : null;
      const where = whereMatch ? normalizeSql(whereMatch[1], t.name) : null;
      if (idx.unique) {
        uniques.push(`${columns.join(",")}|${where ?? ""}`);
      } else {
        indexes.set(idx.name, { name: idx.name, columns, where });
      }
    }
    uniques.sort();
    const fkRows = db.prepare(`PRAGMA foreign_key_list(${JSON.stringify(t.name)})`).all() as {
      table: string;
      from: string;
      to: string | null;
      on_update: string;
      on_delete: string;
    }[];
    const fks = fkRows
      .map((f) =>
        [f.from, "->", `${f.table}.${f.to ?? "id"}`, `del:${f.on_delete}`, `upd:${f.on_update}`]
          .join(" ")
          .toLowerCase()
      )
      .sort();
    out.set(t.name, { columns, indexes, uniques, checks: extractChecks(t.sql, t.name), fks });
  }
  db.close();
  return out;
}

function diffSchemas(labelA: string, a: Map<string, TableSchema>, labelB: string, b: Map<string, TableSchema>): string[] {
  const problems: string[] = [];
  const allTables = new Set([...a.keys(), ...b.keys()]);
  for (const t of [...allTables].sort()) {
    const ta = a.get(t);
    const tb = b.get(t);
    if (!ta) {
      problems.push(`tabella ${t}: presente solo in ${labelB}`);
      continue;
    }
    if (!tb) {
      problems.push(`tabella ${t}: presente solo in ${labelA}`);
      continue;
    }
    const allCols = new Set([...ta.columns.keys(), ...tb.columns.keys()]);
    for (const c of [...allCols].sort()) {
      const ca = ta.columns.get(c);
      const cb = tb.columns.get(c);
      if (!ca || !cb) {
        problems.push(`colonna ${t}.${c}: presente solo in ${!ca ? labelB : labelA}`);
        continue;
      }
      if (ca.type !== cb.type) problems.push(`colonna ${t}.${c}: tipo ${ca.type} (${labelA}) vs ${cb.type} (${labelB})`);
      if (ca.notNull !== cb.notNull) problems.push(`colonna ${t}.${c}: NOT NULL ${ca.notNull} vs ${cb.notNull}`);
      if (ca.dflt !== cb.dflt) problems.push(`colonna ${t}.${c}: DEFAULT ${ca.dflt ?? "∅"} vs ${cb.dflt ?? "∅"}`);
      if (ca.pk !== cb.pk) problems.push(`colonna ${t}.${c}: PK ${ca.pk} vs ${cb.pk}`);
    }
    const allIdx = new Set([...ta.indexes.keys(), ...tb.indexes.keys()]);
    for (const i of [...allIdx].sort()) {
      const ia = ta.indexes.get(i);
      const ib = tb.indexes.get(i);
      if (!ia || !ib) {
        problems.push(`indice ${t}.${i}: presente solo in ${!ia ? labelB : labelA}`);
        continue;
      }
      if (ia.columns.join(",") !== ib.columns.join(","))
        problems.push(`indice ${t}.${i}: colonne [${ia.columns}] vs [${ib.columns}]`);
      if (ia.where !== ib.where)
        problems.push(`indice ${t}.${i}: WHERE ${ia.where ?? "∅"} vs ${ib.where ?? "∅"}`);
    }
    if (JSON.stringify(ta.uniques) !== JSON.stringify(tb.uniques))
      problems.push(`UNIQUE di ${t}: ${labelA}=${JSON.stringify(ta.uniques)} vs ${labelB}=${JSON.stringify(tb.uniques)}`);
    const checksA = JSON.stringify(ta.checks);
    const checksB = JSON.stringify(tb.checks);
    if (checksA !== checksB)
      problems.push(`CHECK di ${t}: ${labelA}=${checksA} vs ${labelB}=${checksB}`);
    if (JSON.stringify(ta.fks) !== JSON.stringify(tb.fks))
      problems.push(`FK di ${t}: ${labelA}=${JSON.stringify(ta.fks)} vs ${labelB}=${JSON.stringify(tb.fks)}`);
  }
  return problems;
}

function run(cmd: string, env: Record<string, string>): void {
  execSync(cmd, { stdio: "pipe", env: { ...process.env, ...env } });
}

function main(): void {
  const argIdx = process.argv.indexOf("--schema-vs");
  const compareTo = argIdx >= 0 ? process.argv[argIdx + 1] : null;

  const stamp = `${process.pid}-${Date.now()}`;
  const pushedDb = path.join(tmpdir(), `tavo-drift-schema-${stamp}.db`);
  const migratedDb = path.join(tmpdir(), `tavo-drift-migrated-${stamp}.db`);
  const cleanup = () => {
    for (const f of [pushedDb, migratedDb]) {
      for (const s of ["", "-wal", "-shm"]) rmSync(`${f}${s}`, { force: true });
    }
  };

  try {
    console.log("[drift] drizzle-kit push da schema.ts su DB vuoto…");
    run(`pnpm exec drizzle-kit push --force`, { DATABASE_URL: `file:${pushedDb}` });
    const schemaSide = readSchema(pushedDb);

    let otherLabel: string;
    let otherSide: Map<string, TableSchema>;
    if (compareTo) {
      if (!existsSync(compareTo)) {
        console.error(`[drift] DB di confronto non trovato: ${compareTo}`);
        process.exit(2);
      }
      // Copia read-only: mai toccare il DB indicato.
      copyFileSync(compareTo, migratedDb);
      if (existsSync(`${compareTo}-wal`)) copyFileSync(`${compareTo}-wal`, `${migratedDb}-wal`);
      otherLabel = compareTo;
      otherSide = readSchema(migratedDb);
      console.log(`[drift] confronto schema.ts ↔ ${compareTo}`);
    } else {
      console.log("[drift] pnpm db:migrate su DB vuoto…");
      run(`pnpm db:migrate`, { DATABASE_URL: `file:${migratedDb}` });
      otherLabel = "migrazioni";
      otherSide = readSchema(migratedDb);
      console.log("[drift] confronto schema.ts ↔ migrazioni");
    }

    const problems = diffSchemas("schema.ts", schemaSide, otherLabel, otherSide);
    if (problems.length === 0) {
      console.log(`[drift] OK: nessuna differenza (${schemaSide.size} tabelle confrontate).`);
      return;
    }
    console.error(`[drift] TROVATE ${problems.length} DIFFERENZE:`);
    for (const p of problems) console.error("  - " + p);
    process.exitCode = 1;
  } finally {
    cleanup();
  }
}

main();
