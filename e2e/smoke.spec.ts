import { test, expect } from "@playwright/test";

const EMAIL = "smoke@tavo.local";
const PASSWORD = "SmokeTest-2026";

/**
 * Smoke E2E: il percorso più basilare — login con l'utente seed e atterraggio
 * nell'area autenticata. Se questo si rompe, l'app non è avviabile per gli altri test.
 */
test("login → area autenticata /app", async ({ page }) => {
  await page.goto("/accedi");
  await page.fill("#email", EMAIL);
  await page.fill("#password", PASSWORD);
  await page.click('button[type="submit"]');

  await page.waitForURL(/\/app(\/|$)/, { timeout: 15_000 });
  await expect(page).toHaveURL(/\/app/);
});
