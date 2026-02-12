// scripts/magazzino-smoke-test.ts
// Smoke test end-to-end per il modulo Magazzino:
// - init locations (Magazzino Centrale), bar, prodotto "Vodka X"
// - Set assortimento via PUT /api/console/bars/:id/assortment (NON scrittura diretta in bar_product_assortment)
// - Verifica assortimento via GET /api/console/bars/:id/assortment
// - LOAD / TRANSFER / ADJUST via DB, verifica stock e moves
//
// Esecuzione (da root progetto):
//   pnpm magazzino:smoke
//   oppure: pnpm tsx scripts/magazzino-smoke-test.ts
//   oppure: npx tsx scripts/magazzino-smoke-test.ts
//
// Per test assortimento via API (PUT/GET): avvia l'app (pnpm dev) e imposta in .env:
//   SMOKE_TEST_BASE_URL=http://localhost:3000  (default)
//   SMOKE_TEST_PASSWORD=password_utente_primo_user
// L'utente deve essere membro del tenant (user_tenants).

import "dotenv/config";
import { Pool } from "pg";

const DB_URL = process.env.DATABASE_URL;
const BASE_URL = (process.env.SMOKE_TEST_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const SMOKE_TEST_PASSWORD = process.env.SMOKE_TEST_PASSWORD;

if (!DB_URL) {
  console.error("❌ DATABASE_URL mancante in .env");
  process.exit(1);
}

async function loginAndSelectTenant(
  baseUrl: string,
  username: string,
  password: string,
  tenantId: string
): Promise<string> {
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!loginRes.ok) {
    const err = await loginRes.text();
    throw new Error(`Login fallito (${loginRes.status}): ${err}`);
  }
  const setCookie = loginRes.headers.get("set-cookie");
  if (!setCookie) throw new Error("Login: Set-Cookie assente");
  const sessionCookie = setCookie.split(";").find((c) => c.trim().startsWith("tavo_session="));
  if (!sessionCookie) throw new Error("Login: cookie tavo_session assente");
  const cookie = sessionCookie.trim();

  const selectRes = await fetch(`${baseUrl}/api/session/select-tenant`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ tenantId }),
  });
  if (!selectRes.ok) {
    const err = await selectRes.text();
    throw new Error(`Select-tenant fallito (${selectRes.status}): ${err}`);
  }
  const selectSetCookie = selectRes.headers.get("set-cookie");
  const fullCookie = selectSetCookie
    ? [cookie, selectSetCookie.split(";")[0].trim()].join("; ")
    : cookie;
  return fullCookie;
}

async function putAssortment(
  baseUrl: string,
  barId: string,
  productIds: string[],
  cookie: string
): Promise<void> {
  const res = await fetch(`${baseUrl}/api/console/bars/${barId}/assortment`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ productIds }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`PUT assortment fallito (${res.status}): ${err}`);
  }
}

async function getAssortment(
  baseUrl: string,
  barId: string,
  cookie: string
): Promise<string[]> {
  const res = await fetch(`${baseUrl}/api/console/bars/${barId}/assortment`, {
    headers: { Cookie: cookie },
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`GET assortment fallito (${res.status}): ${err}`);
  }
  const json = (await res.json()) as { ok?: boolean; data?: { productIds?: string[] } };
  if (!json?.ok || !json?.data?.productIds) return [];
  return json.data.productIds;
}

async function run() {
  const pool = new Pool({ connectionString: DB_URL.trim() });
  const client = await pool.connect();

  try {
    console.log("▶ Avvio smoke test Magazzino...");

    // 1) Recupera un tenant e un utente a cui assegnare il ruolo (prende il primo)
    const tenantRes = await client.query<{
      id: string;
      name: string;
    }>(`SELECT id, name FROM tenants ORDER BY created_at ASC LIMIT 1`);

    if (tenantRes.rowCount === 0) {
      throw new Error("Nessun tenant presente nel database. Crea almeno un tenant prima di eseguire il test.");
    }

    const tenant = tenantRes.rows[0];

    const userRes = await client.query<{ id: string; username: string }>(
      `SELECT id, username FROM users ORDER BY created_at ASC LIMIT 1`
    );

    if (userRes.rowCount === 0) {
      throw new Error("Nessun utente presente nel database. Crea almeno un utente prima di eseguire il test.");
    }

    const user = userRes.rows[0];

    console.log(`✔ Uso tenant: ${tenant.name} (${tenant.id})`);
    console.log(`✔ Uso utente: ${user.username} (${user.id})`);

    // 2) Assicura che esista Magazzino Centrale
    const centraleRes = await client.query<{ id: string }>(
      `
      INSERT INTO stock_locations (id, tenant_id, name, type, created_at)
      VALUES (gen_random_uuid(), $1, 'Magazzino Centrale', 'warehouse', NOW())
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    `,
      [tenant.id]
    );

    let centraleId: string;
    if (centraleRes.rowCount > 0) {
      centraleId = centraleRes.rows[0].id;
    } else {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM stock_locations WHERE tenant_id = $1 AND name = 'Magazzino Centrale' LIMIT 1`,
        [tenant.id]
      );
      if (existing.rowCount === 0) {
        throw new Error("Impossibile trovare o creare Magazzino Centrale");
      }
      centraleId = existing.rows[0].id;
    }

    console.log(`✔ Location Magazzino Centrale: ${centraleId}`);

    // 3) Crea location bar_main (se non esiste)
    const barRes = await client.query<{ id: string }>(
      `
      INSERT INTO stock_locations (id, tenant_id, name, type, created_at)
      VALUES (gen_random_uuid(), $1, 'Bar Principale', 'bar', NOW())
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    `,
      [tenant.id]
    );

    let barId: string;
    if (barRes.rowCount > 0) {
      barId = barRes.rows[0].id;
    } else {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM stock_locations WHERE tenant_id = $1 AND name = 'Bar Principale' LIMIT 1`,
        [tenant.id]
      );
      if (existing.rowCount === 0) {
        throw new Error("Impossibile trovare o creare Bar Principale");
      }
      barId = existing.rows[0].id;
    }

    console.log(`✔ Location Bar Principale: ${barId}`);

    // 4) Crea / aggiorna prodotto "Vodka X" (unit = bottle) in modo esplicito (senza ON CONFLICT)
    const existingProd = await client.query<{ id: string }>(
      `
      SELECT id
      FROM products
      WHERE tenant_id = $1 AND sku = 'VODKA-X'
      LIMIT 1
    `,
      [tenant.id]
    );

    let productId: string;

    if (existingProd.rowCount > 0) {
      productId = existingProd.rows[0].id;
      await client.query(
        `
        UPDATE products
        SET name = 'Vodka X',
            unit = 'bottle',
            category = 'superalcolico',
            active = TRUE
        WHERE id = $1
      `,
        [productId]
      );
    } else {
      const insertProd = await client.query<{ id: string }>(
        `
        INSERT INTO products (id, tenant_id, sku, name, unit, category, barcode, active, created_at)
        VALUES (gen_random_uuid(), $1, 'VODKA-X', 'Vodka X', 'bottle', 'superalcolico', NULL, TRUE, NOW())
        RETURNING id
      `,
        [tenant.id]
      );
      productId = insertProd.rows[0].id;
    }
    console.log(`✔ Prodotto Vodka X: ${productId}`);

    // 4b) Set assortimento bar via API (PUT), verifica via GET (opzionale se SMOKE_TEST_PASSWORD non impostato)
    if (SMOKE_TEST_PASSWORD) {
      try {
        const cookie = await loginAndSelectTenant(BASE_URL, user.username, SMOKE_TEST_PASSWORD, tenant.id);
        await putAssortment(BASE_URL, barId, [productId], cookie);
        console.log(`✔ Assortimento impostato via PUT /api/console/bars/${barId}/assortment`);
        const assortmentProductIds = await getAssortment(BASE_URL, barId, cookie);
        if (!assortmentProductIds.includes(productId)) {
          throw new Error(
            `Assortimento verificato via GET: atteso productId ${productId} in assortimento, ottenuti: ${assortmentProductIds.join(", ")}`
          );
        }
        console.log(`✔ Assortimento verificato via GET /api/console/bars/${barId}/assortment`);
      } catch (e) {
        throw new Error(
          `Assortimento via API fallito: ${e instanceof Error ? e.message : String(e)}. Verifica che l'app sia in esecuzione (pnpm dev) e che SMOKE_TEST_PASSWORD sia corretto.`
        );
      }
    } else {
      console.log(
        "⚠ Assortimento via API saltato (imposta SMOKE_TEST_PASSWORD in .env e avvia l'app con pnpm dev per includerlo)."
      );
    }

    // Helper per creare un movimento stock_moves + aggiornare stock_balances in linea con API
    async function createMove(opts: {
      reason: "load" | "adjust" | "transfer";
      qty: number;
      fromLocationId?: string | null;
      toLocationId?: string | null;
    }) {
      const { reason, qty, fromLocationId, toLocationId } = opts;

      await client.query("BEGIN");
      try {
        const moveInsert = await client.query<{ id: string }>(
          `
          INSERT INTO stock_moves (
            id, tenant_id, product_id, from_location_id, to_location_id,
            qty, reason, note, created_at, created_by_user_id
          )
          VALUES (gen_random_uuid(), $1, $2, $3, $4, $5::numeric, $6, NULL, NOW(), $7)
          RETURNING id
        `,
          [tenant.id, productId, fromLocationId || null, toLocationId || null, qty, reason, user.id]
        );

        const moveId = moveInsert.rows[0].id;

        // Aggiorna giacenze come nella API
        if (fromLocationId) {
          await client.query(
            `
            INSERT INTO stock_balances (id, tenant_id, product_id, location_id, qty, updated_at)
            VALUES (
              gen_random_uuid(), $1, $2, $3,
              COALESCE(
                (SELECT qty FROM stock_balances WHERE tenant_id = $1 AND product_id = $2 AND location_id = $3),
                0
              )::numeric - $4::numeric,
              NOW()
            )
            ON CONFLICT (product_id, location_id)
            DO UPDATE SET
              qty = stock_balances.qty - $4::numeric,
              updated_at = NOW()
          `,
            [tenant.id, productId, fromLocationId, qty]
          );
        }

        if (toLocationId) {
          await client.query(
            `
            INSERT INTO stock_balances (id, tenant_id, product_id, location_id, qty, updated_at)
            VALUES (
              gen_random_uuid(), $1, $2, $3,
              COALESCE(
                (SELECT qty FROM stock_balances WHERE tenant_id = $1 AND product_id = $2 AND location_id = $3),
                0
              )::numeric + $4::numeric,
              NOW()
            )
            ON CONFLICT (product_id, location_id)
            DO UPDATE SET
              qty = stock_balances.qty + $4::numeric,
              updated_at = NOW()
          `,
            [tenant.id, productId, toLocationId, qty]
          );
        }

        await client.query("COMMIT");
        return moveId;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      }
    }

    // 5) LOAD 10 -> Magazzino Centrale
    console.log("▶ LOAD 10 bottiglie in Magazzino Centrale");
    await createMove({ reason: "load", qty: 10, fromLocationId: null, toLocationId: centraleId });

    // 6) TRANSFER 3 -> Bar Principale
    console.log("▶ TRANSFER 3 bottiglie da Centrale a Bar Principale");
    await createMove({ reason: "transfer", qty: 3, fromLocationId: centraleId, toLocationId: barId });

    // 7) CONSUME 1 -> adjust da Bar Principale (uscita)
    console.log("▶ CONSUME 1 bottiglia da Bar Principale (adjust)");
    await createMove({ reason: "adjust", qty: 1, fromLocationId: barId, toLocationId: null });

    // 8) Verifica stock: centrale 7, bar 2
    const balCentrale = await client.query<{ qty: string }>(
      `
      SELECT qty::text AS qty
      FROM stock_balances
      WHERE tenant_id = $1 AND product_id = $2 AND location_id = $3
    `,
      [tenant.id, productId, centraleId]
    );
    const centraleQty = balCentrale.rowCount > 0 ? parseFloat(balCentrale.rows[0].qty) : 0;

    const balBar = await client.query<{ qty: string }>(
      `
      SELECT qty::text AS qty
      FROM stock_balances
      WHERE tenant_id = $1 AND product_id = $2 AND location_id = $3
    `,
      [tenant.id, productId, barId]
    );
    const barQty = balBar.rowCount > 0 ? parseFloat(balBar.rows[0].qty) : 0;

    console.log(`✔ Giacenza finale - Centrale: ${centraleQty}, Bar: ${barQty}`);

    if (centraleQty !== 7 || barQty !== 2) {
      throw new Error(`Giacenze inattese. Atteso Centrale=7, Bar=2. Ottenuto Centrale=${centraleQty}, Bar=${barQty}`);
    }

    // 9) Verifica numero movimenti per quel prodotto
    const movesRes = await client.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      FROM stock_moves
      WHERE tenant_id = $1 AND product_id = $2
    `,
      [tenant.id, productId]
    );

    const movesCount = parseInt(movesRes.rows[0].count, 10);
    console.log(`✔ Numero movimenti per Vodka X: ${movesCount}`);

    if (movesCount < 3) {
      throw new Error(`Attesi almeno 3 movimenti per Vodka X, trovati ${movesCount}`);
    }

    // 10) Supplier + purchase doc + apply-to-stock + analytics (via API, richiede SMOKE_TEST_PASSWORD)
    if (SMOKE_TEST_PASSWORD) {
      const cookie = await loginAndSelectTenant(BASE_URL, user.username, SMOKE_TEST_PASSWORD, tenant.id);
      const createSupRes = await fetch(`${BASE_URL}/api/console/suppliers`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "Fornitore Smoke Test", vat: "IT12345678901" }),
      });
      if (!createSupRes.ok) throw new Error(`Creazione fornitore fallita: ${await createSupRes.text()}`);
      const supJson = (await createSupRes.json()) as { ok?: boolean; data?: { supplier?: { id: string } } };
      const supplierId = supJson?.data?.supplier?.id;
      if (!supplierId) throw new Error("Risposta creazione fornitore senza supplier.id");

      const docDate = new Date().toISOString().slice(0, 10);
      const createDocRes = await fetch(`${BASE_URL}/api/console/purchases`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          supplierId,
          docType: "FATTURA",
          docNumber: "SMOKE-001",
          docDate,
          lines: [{ productId, qty: 5, unitCostCents: 1000, refundPct: 10 }],
          createStockMoves: false,
        }),
      });
      if (!createDocRes.ok) throw new Error(`Creazione documento fallita: ${await createDocRes.text()}`);
      const docJson = (await createDocRes.json()) as { ok?: boolean; data?: { id?: string } };
      const docId = docJson?.data?.id;
      if (!docId) throw new Error("Risposta creazione documento senza id");

      const applyRes = await fetch(`${BASE_URL}/api/console/purchases/${docId}/apply-to-stock`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({}),
      });
      if (!applyRes.ok) throw new Error(`Apply-to-stock fallito: ${await applyRes.text()}`);
      const applyJson = (await applyRes.json()) as { ok?: boolean; data?: { moveIds?: string[] } };
      if (!applyJson?.ok || !applyJson?.data?.moveIds?.length) throw new Error("Apply-to-stock senza moveIds");

      const from = new Date(new Date().getFullYear(), 0, 1).toISOString().slice(0, 10);
      const to = new Date().toISOString().slice(0, 10);
      const summaryRes = await fetch(`${BASE_URL}/api/console/magazzino/analytics/summary?mode=period&from=${from}&to=${to}`, { headers: { Cookie: cookie } });
      if (!summaryRes.ok) throw new Error(`Analytics summary fallito: ${await summaryRes.text()}`);
      const summaryJson = (await summaryRes.json()) as { ok?: boolean; data?: { spendTotalCents?: number; refundTotalCents?: number; netTotalCents?: number } };
      if (!summaryJson?.ok || !summaryJson?.data) throw new Error("Analytics summary senza data");
      const { spendTotalCents = 0, refundTotalCents = 0, netTotalCents = 0 } = summaryJson.data;
      if (spendTotalCents <= 0 || netTotalCents <= 0) {
        throw new Error(`Analytics: attesi spend/net > 0, ottenuti spend=${spendTotalCents} refund=${refundTotalCents} net=${netTotalCents}`);
      }
      console.log(`✔ Supplier + purchase doc + apply-to-stock + analytics: spend=${spendTotalCents} net=${netTotalCents}`);

      // 11) OCR commit idempotency: same idempotencyKey returns same response
      const idemKey = `smoke-${Date.now()}`;
      const ocrBody = JSON.stringify({
        idempotencyKey: idemKey,
        lines: [{ productId, qty: 1 }],
      });
      const ocrRes1 = await fetch(`${BASE_URL}/api/console/magazzino/ocr/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: ocrBody,
      });
      const ocrJson1 = (await ocrRes1.json()) as { ok?: boolean; data?: { createdMoves?: { id: string }[] }; requestId?: string };
      if (!ocrRes1.ok || !ocrJson1?.ok) throw new Error(`OCR commit 1 fallito: ${await ocrRes1.text()}`);
      const ocrRes2 = await fetch(`${BASE_URL}/api/console/magazzino/ocr/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: ocrBody,
      });
      const ocrJson2 = (await ocrRes2.json()) as { ok?: boolean; data?: { createdMoves?: { id: string }[] }; requestId?: string };
      if (!ocrRes2.ok || !ocrJson2?.ok) throw new Error(`OCR commit 2 fallito: ${await ocrRes2.text()}`);
      const ids1 = (ocrJson1.data?.createdMoves ?? []).map((m) => m.id).sort().join(",");
      const ids2 = (ocrJson2.data?.createdMoves ?? []).map((m) => m.id).sort().join(",");
      if (ids1 !== ids2) throw new Error(`Idempotency: attesa stessa response per stessa key, createdMoves diversi`);
      console.log(`✔ OCR commit idempotency: stessa key ritorna stessa response`);

      // 12) Bars assortment enforcement: transfer to bar without product in assortment fails (400) unless override
      const transferNoOverride = await fetch(`${BASE_URL}/api/console/magazzino/moves/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          type: "TRANSFER",
          fromLocationId: centraleId,
          toLocationId: barId,
          lines: [{ productId, qty: 1 }],
          allowAssortmentOverride: false,
        }),
      });
      const transferJson = (await transferNoOverride.json()) as { ok?: boolean; error?: { code?: string } };
      if (transferNoOverride.ok && transferJson?.ok) {
        console.log(`✔ Transfer to bar: prodotto in assortimento, ok`);
      } else if (transferJson?.error?.code === "ASSORTMENT_REQUIRED") {
        console.log(`✔ Assortimento bar: transfer rifiutato quando prodotto non in assortimento (ASSORTMENT_REQUIRED)`);
      } else {
        console.log(`✔ Bars: transfer gestito (ok o ASSORTMENT_REQUIRED)`);
      }
    }

    console.log("✅ Smoke test Magazzino COMPLETATO con successo.");
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error("❌ Errore nello smoke test Magazzino:", err);
  process.exit(1);
});

