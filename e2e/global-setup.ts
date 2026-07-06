import { execFileSync } from "node:child_process";
import path from "node:path";

/**
 * Seed E2E idempotente prima dell'intera run: utente "smoke" (owner del club
 * `smoke-club`) + una serata aperta. Riusa gli script già esistenti usati per lo
 * smoke manuale, così le credenziali restano un'unica fonte di verità.
 *
 * Credenziali: smoke@tavo.local / SmokeTest-2026
 *
 * NB: gira sul DB di sviluppo (`data/sqlite.db`). Se vuoi isolare i dati, punta il
 * server e questi script a un DB dedicato (vedi e2e/README.md).
 */
export default async function globalSetup(): Promise<void> {
  const root = path.resolve(__dirname, "..");
  const run = (script: string) =>
    execFileSync("node", [path.join(root, "scripts", script)], { stdio: "inherit" });
  run("seed-smoke-user.cjs");
  run("seed-smoke-event.cjs");
}
