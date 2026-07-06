import { defineConfig, devices } from "@playwright/test";

/**
 * Harness E2E (F8 — hardening). Gira contro `next dev` sul DB di sviluppo
 * (`data/sqlite.db`), seedato da `e2e/global-setup.ts` con l'utente e la serata
 * "smoke" (idempotenti). Per isolare i dati di test da quelli di sviluppo vedi le
 * note in `e2e/README.md` (DB dedicato).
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
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm dev",
    url: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
