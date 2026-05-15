/**
 * Cleanup floorplan orfane create da tentativi falliti di approvazione richiesta.
 *
 * Background: prima del fix sulla FK `floorplan_requests.assigned_template_id` →
 * `floorplan_templates.id`, ogni tentativo di approvazione con un global layout
 * inseriva il `floorplans` row + i suoi `floorplan_objects` PRIMA di provare
 * l'UPDATE della request, che falliva sulla FK. Le tre query non erano in
 * transazione, quindi l'INSERT non veniva rolled-back → orfane.
 *
 * Definizione di orfana: una `floorplans` row la cui id NON è referenziata da
 * nessuna `floorplan_requests.created_floorplan_id`.
 *
 * Strategia: gruppo orfane per (tenant_id, location_id, name). Per ogni gruppo
 * con N>1 righe identiche (=stessa origine, retry consecutivi), tengo la più
 * recente (max created_at) e cancello le altre. Le singole orfane (gruppi N=1)
 * NON vengono toccate — potrebbero essere piantine legittime con request
 * sganciata per altri motivi.
 *
 * USAGE:
 *   npx tsx scripts/cleanup-orphan-floorplans.ts             # dry-run
 *   npx tsx scripts/cleanup-orphan-floorplans.ts --confirm   # esegue + backup
 *   npx tsx scripts/cleanup-orphan-floorplans.ts --confirm --relink
 *     # come sopra + collega la piantina tenuta alla request APPROVED
 *     # corrispondente (stesso tenant, created_floorplan_id NULL).
 *
 * Prima di lanciare: fermare `npm run dev` (better-sqlite3 prende lock esclusivo).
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

type FloorplanRow = {
  id: string;
  tenantId: string;
  locationId: string;
  name: string;
  createdAt: string;
};

function main() {
  const args = process.argv.slice(2);
  const confirm = args.includes("--confirm");
  const relink = args.includes("--relink");
  const dbPath = getDbPath();

  if (!fs.existsSync(dbPath)) {
    console.error(`[cleanup-orphan-floorplans] DB non trovato a ${dbPath}`);
    process.exit(1);
  }

  console.log(`[cleanup-orphan-floorplans] DB: ${dbPath}`);
  console.log(`[cleanup-orphan-floorplans] mode: ${confirm ? "EXECUTE (--confirm)" : "DRY-RUN"}`);
  console.log(`[cleanup-orphan-floorplans] relink to APPROVED request: ${relink ? "YES" : "no"}`);

  if (confirm) {
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const backup = `${dbPath}.before-cleanup-orphan-floorplans-${ts}.bak`;
    fs.copyFileSync(dbPath, backup);
    console.log(`[cleanup-orphan-floorplans] backup creato: ${backup}`);
  }

  const db = new Database(dbPath);
  db.pragma("foreign_keys = ON");

  // 1) Trova orfane: floorplans non referenziate da nessuna floorplan_requests
  const orphans = db
    .prepare(
      `SELECT f.id            AS id,
              f.tenant_id     AS tenantId,
              f.location_id   AS locationId,
              f.name          AS name,
              f.created_at    AS createdAt
       FROM floorplans f
       LEFT JOIN floorplan_requests r ON r.created_floorplan_id = f.id
       WHERE r.id IS NULL
       ORDER BY f.tenant_id, f.location_id, f.name, f.created_at`
    )
    .all() as FloorplanRow[];

  console.log(`\n[cleanup-orphan-floorplans] Orfane totali: ${orphans.length}`);
  if (orphans.length === 0) {
    db.close();
    return;
  }

  // 2) Raggruppa per (tenant, location, name) per identificare i retry-cluster
  const groups = new Map<string, FloorplanRow[]>();
  for (const o of orphans) {
    const key = `${o.tenantId}|${o.locationId}|${o.name}`;
    const arr = groups.get(key) ?? [];
    arr.push(o);
    groups.set(key, arr);
  }

  const toDelete: FloorplanRow[] = [];
  const toKeep: FloorplanRow[] = [];

  for (const [key, rows] of groups) {
    if (rows.length === 1) {
      console.log(`  · gruppo singolo (NON tocco): ${key}  (id=${rows[0].id})`);
      continue;
    }
    // Più orfane identiche → tieni la più recente
    rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const keep = rows[rows.length - 1];
    const drop = rows.slice(0, -1);
    toKeep.push(keep);
    toDelete.push(...drop);
    console.log(`  · gruppo retry "${key}":`);
    console.log(`     KEEP   ${keep.id} (${keep.createdAt})`);
    for (const d of drop) console.log(`     DROP   ${d.id} (${d.createdAt})`);
  }

  console.log(`\n[cleanup-orphan-floorplans] Da cancellare: ${toDelete.length} floorplans`);
  console.log(`[cleanup-orphan-floorplans] Da mantenere:   ${toKeep.length} floorplans`);

  if (!confirm) {
    console.log("\n[cleanup-orphan-floorplans] DRY-RUN: nessuna modifica eseguita. Riesegui con --confirm.");
    db.close();
    return;
  }

  if (toDelete.length === 0 && !relink) {
    console.log("\n[cleanup-orphan-floorplans] Niente da fare.");
    db.close();
    return;
  }

  const delObjects = db.prepare("DELETE FROM floorplan_objects WHERE floorplan_id = ?");
  const delFloorplan = db.prepare("DELETE FROM floorplans WHERE id = ?");
  const findApprovedReq = db.prepare(
    `SELECT id FROM floorplan_requests
     WHERE tenant_id = ? AND status = 'APPROVED' AND created_floorplan_id IS NULL
     ORDER BY created_at DESC LIMIT 1`
  );
  const linkReq = db.prepare("UPDATE floorplan_requests SET created_floorplan_id = ? WHERE id = ?");

  const tx = db.transaction(() => {
    for (const d of toDelete) {
      const nObj = delObjects.run(d.id).changes;
      const nFp = delFloorplan.run(d.id).changes;
      console.log(`   deleted ${nObj} objects + ${nFp} floorplan row for ${d.id}`);
    }
    if (relink) {
      for (const k of toKeep) {
        const req = findApprovedReq.get(k.tenantId) as { id: string } | undefined;
        if (req) {
          linkReq.run(k.id, req.id);
          console.log(`   linked floorplan ${k.id} → request ${req.id}`);
        } else {
          console.log(`   no APPROVED+unlinked request for tenant ${k.tenantId} → skip relink for ${k.id}`);
        }
      }
    }
  });

  tx();

  console.log("\n[cleanup-orphan-floorplans] COMMIT OK");
  db.close();
}

main();
