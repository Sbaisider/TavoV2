import { test, expect, type Page } from "@playwright/test";

const EMAIL = "smoke@tavo.local";
const PASSWORD = "SmokeTest-2026";
const CLUB = "smoke-club";

async function login(page: Page): Promise<void> {
  await page.goto("/accedi");
  await page.fill("#email", EMAIL);
  await page.fill("#password", PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/app(\/|$)/, { timeout: 15_000 });
}

test.describe("Serata — percorso critico lato club", () => {
  test("apri la serata aperta e vedi la sezione tavoli", async ({ page }) => {
    await login(page);
    await page.goto(`/app/club/${CLUB}/serate`);

    // Apri la prima serata (la smoke è 'open'). TODO: se hai un data-testid sulla
    // card serata, preferiscilo a questo selettore per href.
    const firstEvent = page.locator('a[href*="/serate/"]').first();
    await expect(firstEvent).toBeVisible({ timeout: 10_000 });
    await firstEvent.click();
    await page.waitForURL(/\/serate\/[^/]+/);

    // La serata mostra i tavoli: mappa live se la piantina è materializzata,
    // altrimenti list-mode. In entrambi i casi compare la sezione "tavoli".
    await expect(page.getByText(/tavol/i).first()).toBeVisible();
  });

  /**
   * Flusso completo piantina admin→club→live. Marcato `fixme` perché richiede:
   *   - un Platform Admin (`pnpm make:admin <email>`) per l'editor/assegnazioni,
   *   - la conferma dei selettori dell'editor e della lista assegnazioni.
   * Struttura da completare:
   *   1. login platform admin → /app/admin/floorplan-editor → disegna forme + salva template
   *   2. /app/admin/floorplan-assignments → assegna il template a smoke-club / sede-smoke
   *      (verifica anche il guard: con serata aperta l'assegnazione deve fallire → EVENT_OPEN)
   *   3. login owner → /app/club/smoke-club/piantine → la piantina è visibile/operativa
   *   4. prenota un tavolo → apri la serata → la mappa live mostra il tavolo prenotato
   */
  test.fixme("flusso completo piantina admin→assegna→materializza→prenota→live", async () => {
    // Da implementare dopo aver seedato un platform admin e confermato i selettori.
  });
});
