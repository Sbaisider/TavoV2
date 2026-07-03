// Esegue `next build` con ANALYZE=true per generare i report di bundle size
// di @next/bundle-analyzer. Wrapper cross-platform (Windows/posix) senza
// dipendere da cross-env. Lanciare con `pnpm analyze`.
// Vedi docs/PWA_PERFORMANCE_BUDGET.md.
import { spawnSync } from "node:child_process";

const result = spawnSync("next", ["build"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, ANALYZE: "true" },
});

process.exit(result.status ?? 1);
