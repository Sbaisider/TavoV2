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
   * Flusso completo piantina (TS-2.3): il layout "Layout E2E" è seedato in
   * global-setup (il disegno a canvas resta fuori dagli E2E, troppo fragile);
   * l'assegnazione passa dalla UI admin vera, con il guard EVENT_OPEN prima.
   *   1. platform admin → assegnazione con serata aperta → errore EVENT_OPEN
   *   2. owner chiude la serata (API transition) → admin ri-assegna → successo
   *   3. owner: /piantine mostra la stanza; riapre la serata
   *   4. owner: prenota il tavolo materializzato E2E-1 (API) → la mappa live
   *      della serata lo mostra occupato (data-live-status) con l'ospite in lista
   */
  test("flusso completo piantina admin→assegna→materializza→prenota→live", async ({ browser }) => {
    test.setTimeout(120_000);
    const adminCtx = await browser.newContext();
    const ownerCtx = await browser.newContext();
    const admin = await adminCtx.newPage();
    const owner = await ownerCtx.newPage();

    // Login owner (serve per transition/prenotazioni) e admin.
    await login(owner);
    await admin.goto("/accedi");
    await admin.fill("#email", "pa-smoke@tavo.local");
    await admin.fill("#password", PASSWORD);
    await admin.click('button[type="submit"]');
    await admin.waitForURL(/\/app(\/|$)/, { timeout: 15_000 });

    // Id utili via API owner: tenant + serata aperta.
    const meRes = await owner.request.get("/api/auth/me");
    const me = await meRes.json();
    const tenantId: string = me?.data?.tenant?.id ?? me?.data?.memberships?.[0]?.tenant?.id;
    expect(tenantId, "tenantId dalla sessione owner").toBeTruthy();
    const eventsRes = await owner.request.get(`/api/events?tenantId=${tenantId}`);
    const events = (await eventsRes.json())?.data as Array<{
      id: string;
      status: string;
      locationId: string | null;
    }>;
    const openEvent = events.find((e) => e.status === "open");
    expect(openEvent, "serata aperta dal seed").toBeTruthy();
    const seededEventId = openEvent!.id;
    const locationId = openEvent!.locationId;
    expect(locationId, "sede della serata smoke").toBeTruthy();

    // 1. Admin: assegnazione con serata aperta sulla sede → guard EVENT_OPEN.
    await admin.goto("/app/admin/floorplan-assignments");
    await admin.selectOption("#clubSelect", CLUB);
    await admin.getByRole("button", { name: "Carica" }).click();
    await admin.selectOption("#locSelect", { label: "Sede Smoke" });
    await admin.selectOption("#layoutSelect", { label: "Layout E2E" });
    await admin.getByRole("button", { name: "Aggiungi stanza" }).click();
    await expect(admin.getByText(/La sede ha una serata aperta/i)).toBeVisible();

    // 2. Owner chiude la serata → admin ri-assegna → successo e stanza in tabella.
    const closeRes = await owner.request.post(`/api/events/${seededEventId}/transition`, {
      data: { status: "closed" },
    });
    expect(closeRes.ok()).toBeTruthy();
    await admin.getByRole("button", { name: "Aggiungi stanza" }).click();
    await expect(admin.getByText(/«Layout E2E» assegnata a «Sede Smoke»/)).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      admin.locator("table tbody tr", { hasText: "Layout E2E" }).first()
    ).toBeVisible();

    // 3. Owner: la stanza è visibile in /piantine; una serata chiusa non si
    // riapre (open→closed è terminale) → se ne crea una NUOVA sulla stessa sede.
    await owner.goto(`/app/club/${CLUB}/piantine`);
    await expect(owner.getByText("Layout E2E").first()).toBeVisible({ timeout: 15_000 });

    const startMs = Date.now() + 24 * 60 * 60 * 1000;
    const createRes = await owner.request.post(`/api/events`, {
      data: {
        tenantId,
        locationId,
        name: "Serata Piantina E2E",
        dateStart: new Date(startMs).toISOString(),
        dateEnd: new Date(startMs + 6 * 60 * 60 * 1000).toISOString(),
        visibility: "PRIVATE",
        currency: "EUR",
      },
    });
    expect(createRes.ok()).toBeTruthy();
    const eventId = (await createRes.json())?.data?.id as string;
    expect(eventId, "id della nuova serata").toBeTruthy();
    // createEvent crea già in `scheduled`: serve solo l'apertura.
    const openRes = await owner.request.post(`/api/events/${eventId}/transition`, {
      data: { status: "open" },
    });
    expect(openRes.ok(), `apertura serata: ${await openRes.text()}`).toBeTruthy();

    // 4. Prenota il tavolo materializzato E2E-1 e verifica la mappa live.
    const tablesRes = await owner.request.get(`/api/tables?tenantId=${tenantId}`);
    const tables = (await tablesRes.json())?.data as Array<{ id: string; code: string }>;
    const e2eTable = tables.find((t) => t.code === "E2E-1");
    expect(e2eTable, "tavolo E2E-1 materializzato dal layout").toBeTruthy();

    const resvRes = await owner.request.post(`/api/club/${CLUB}/reservations`, {
      data: { venueTableId: e2eTable!.id, eventId, guestName: "Ospite E2E", pax: 4 },
    });
    expect(resvRes.ok()).toBeTruthy();

    await owner.goto(`/app/club/${CLUB}/serate/${eventId}`);
    const liveTable = owner.getByTestId("live-table-E2E-1");
    await expect(liveTable).toBeVisible({ timeout: 15_000 });
    await expect(liveTable).toHaveAttribute("data-live-status", /RESERVED|ACTIVE/);
    await expect(owner.getByText("Ospite E2E").first()).toBeVisible();

    await adminCtx.close();
    await ownerCtx.close();
  });
});
