/**
 * Wrapper degli E2E (TS-1.1). Il dev server E2E gira su .next-e2e
 * (NEXT_DIST_DIR, vedi playwright.config.ts) per non contendere .next a un
 * dev server attivo; `next dev` però riscrive next-env.d.ts (puntandolo a
 * .next-e2e) e riformatta tsconfig.json, e lo fa anche allo shutdown — dopo
 * il globalTeardown di Playwright. Questo wrapper fa snapshot dei due file,
 * lancia Playwright e li ripristina quando il processo è davvero terminato.
 *
 * Uso: pnpm test:e2e [args di playwright]  ·  pnpm test:e2e:ui
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const PRESERVE = ["next-env.d.ts", "tsconfig.json"] as const;

const snapshots = new Map<string, Buffer>();
for (const file of PRESERVE) {
  snapshots.set(file, fs.readFileSync(path.join(root, file)));
}

const args = process.argv.slice(2);
const result = spawnSync("pnpm", ["exec", "playwright", "test", ...args], {
  cwd: root,
  stdio: "inherit",
  shell: true,
});

for (const [file, content] of snapshots) {
  const target = path.join(root, file);
  if (!fs.readFileSync(target).equals(content)) {
    fs.writeFileSync(target, content);
    console.log(`[e2e] ripristinato ${file} (riscritto dal dev server su .next-e2e)`);
  }
}

process.exit(result.status ?? 1);
