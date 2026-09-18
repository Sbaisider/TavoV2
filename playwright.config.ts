import { defineConfig, devices } from "@playwright/test";

/**
 * Harness E2E (F8 — hardening, TS-0.2). Gira contro un server dedicato sulla
 * porta 3210 con DATABASE_URL puntato a `data/e2e.db`, ricreato dalle
 * migrazioni e seedato da `e2e/global-setup.ts` a ogni run. Il DB di sviluppo
 * `data/sqlite.db` non viene mai toccato.
 *
 * Uso: `pnpm test:e2e` (headless) · `pnpm test:e2e:ui` (interattivo).
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3210",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Porta dedicata: mai riusare il dev server (che punta a data/sqlite.db).
    command: "pnpm exec next dev -p 3210",
    url: process.env.E2E_BASE_URL ?? "http://localhost:3210",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: "file:./data/e2e.db",
      // Build dir dedicata: nessuna contesa di .next con un dev server attivo.
      NEXT_DIST_DIR: ".next-e2e",
    },
  },
});
