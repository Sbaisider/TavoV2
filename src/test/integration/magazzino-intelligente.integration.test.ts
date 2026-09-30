/**
 * Magazzino intelligente (TS-2.4): standard per zona → distinta di prelievo col
 * delta arrotondato al pack, spunta idempotente che registra il TRANSFER,
 * inventario conta rapida con rettifiche INVENTARIO tutto-o-niente, proposta
 * d'ordine per fornitore sui 3 orizzonti e PDF brandizzati Tavò.
 *
 * I test sono sequenziali e condividono lo stato del setup (stesso pattern
 * degli altri file di integrazione del progetto): ogni `it` parte dallo stato
 * lasciato dal precedente.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";
import { ensureMainWarehouse, createZone } from "@/services/warehouse.service";
import { createLoad } from "@/services/stock-loads.service";
import { setZoneStandards, listZoneStandards } from "@/services/zone-standards.service";
import {
  generatePickLists,
  checkPickListItem,
  getPickList,
  roundUpToPack,
  isCambusaZoneName,
  PICK_LISTS_ERROR_CODES,
} from "@/services/pick-lists.service";
import {
  getCountSheet,
  applyInventoryCount,
  INVENTORY_COUNT_ERROR_CODES,
} from "@/services/inventory-count.service";
import { getOrderProposal, type OrderProposalHorizon } from "@/services/order-proposals.service";
import { listMovements } from "@/services/stock-movements.service";
import { buildBrandedReportLines } from "@/lib/reports/branded-pdf";
import { buildTextPdf } from "@/lib/reports/pdf-builder";

const now = () => new Date().toISOString();

async function seedUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `int-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Magazziniere",
    createdAt: now(),
  });
  return id;
}

/** Esito ok atteso: in caso di errore il test fallisce col codice del servizio. */
type ServiceFailure = { ok: false; code: string; message: string };
function unwrap<T>(res: { ok: true; data: T } | ServiceFailure): T {
  if (!res.ok) throw new Error(`Esito inatteso: ${res.code} — ${res.message}`);
  return res.data;
}

describe("magazzino intelligente (TS-2.4)", () => {
  let tenantId: string;
  let userId: string;
  let mainZoneId: string;
  let barMainId: string;
  let cambusaId: string;
  let vodkaId: string; // "Vodka Pack", pack da 6
  let ginId: string; // "Gin Singolo", senza pack

  // Stato progressivo tra i test.
  let pickListId: string;
  let vodkaItemId: string;
  let ginItemId: string;

  /** Giacenza fisica di (zona, prodotto); 0 se la riga stock non esiste. */
  async function getStockQty(zoneId: string, productId: string): Promise<number> {
    const rows = await db
      .select()
      .from(schema.warehouseStock)
      .where(
        and(eq(schema.warehouseStock.zoneId, zoneId), eq(schema.warehouseStock.productId, productId))
      );
    return rows[0]?.quantity ?? 0;
  }

  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }

    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    tenantId = fx.tenantId;
    userId = await seedUser();
    const t = now();

    // Magazzino centrale + due zone: un bar (destinatario delle distinte)
    // e la cambusa (mai destinataria automatica).
    mainZoneId = unwrap(await ensureMainWarehouse(tenantId)).id;
    barMainId = unwrap(await createZone(tenantId, { locationId: fx.locationAId, name: "Bar Main" })).id;
    cambusaId = unwrap(await createZone(tenantId, { locationId: fx.locationAId, name: "Cambusa" })).id;

    // Due prodotti: uno confezionato (pack da 6) e uno a pezzi singoli.
    vodkaId = crypto.randomUUID();
    ginId = crypto.randomUUID();
    await db.insert(schema.products).values([
      {
        id: vodkaId,
        tenantId,
        name: "Vodka Pack",
        category: "bottiglie",
        defaultPriceCents: 9000,
        volumeLabel: "1L",
        packSize: 6,
        createdAt: t,
        updatedAt: t,
      },
      {
        id: ginId,
        tenantId,
        name: "Gin Singolo",
        category: "bottiglie",
        defaultPriceCents: 8000,
        volumeLabel: "70cl",
        packSize: null,
        createdAt: t,
        updatedAt: t,
      },
    ]);

    // Primo carico bolla: riempie il magazzino centrale.
    unwrap(
      await createLoad(tenantId, userId, {
        supplierName: "Nobis SRL",
        documentRef: "DDT 1/2026",
        lines: [
          // Vodka Pack: 4 CT × 6 = 24 pezzi.
          {
            kind: "existing",
            productId: vodkaId,
            quantity: 24,
            unitReceived: "CT",
            quantityUnits: 4,
            packSize: 6,
            unitPriceCents: 1200,
          },
          // Gin Singolo: 10 BT, nessun pack.
          {
            kind: "existing",
            productId: ginId,
            quantity: 10,
            unitReceived: "BT",
            quantityUnits: 10,
            packSize: null,
            unitPriceCents: 1500,
          },
        ],
      })
    );
    expect(await getStockQty(mainZoneId, vodkaId)).toBe(24);
    expect(await getStockQty(mainZoneId, ginId)).toBe(10);
  });

  it("genera la distinta col delta arrotondato al pack; la cambusa non è mai destinataria automatica", async () => {
    // Standard del bar: Vodka 10 (pack 6 → richiesta 12), Gin 3 (pezzi singoli).
    unwrap(
      await setZoneStandards(tenantId, barMainId, [
        { productId: vodkaId, standardQty: 10 },
        { productId: ginId, standardQty: 3 },
      ])
    );
    // Standard anche sulla cambusa: pur avendoli, NON deve ricevere distinte.
    unwrap(await setZoneStandards(tenantId, cambusaId, [{ productId: vodkaId, standardQty: 5 }]));

    const standards = unwrap(await listZoneStandards(tenantId, barMainId));
    expect(standards).toHaveLength(2);
    expect(standards.find((s) => s.productId === vodkaId)?.standardQty).toBe(10);
    expect(standards.find((s) => s.productId === ginId)?.standardQty).toBe(3);

    // Generazione per tutte le zone: Bar Main creata, Cambusa saltata.
    const gen = unwrap(await generatePickLists(tenantId, { origin: "inventory", actorUserId: userId }));
    expect(gen.generated).toHaveLength(2);

    const barSummary = gen.generated.find((g) => g.zoneId === barMainId);
    expect(barSummary?.created).toBe(true);
    expect(barSummary?.itemCount).toBe(2);
    expect(barSummary?.pickListId).toBeDefined();
    pickListId = barSummary!.pickListId!;

    const cambusaSummary = gen.generated.find((g) => g.zoneId === cambusaId);
    expect(cambusaSummary?.created).toBe(false);
    expect(cambusaSummary?.skippedReason).toBe("CAMBUSA");

    // Righe della distinta: delta 10−0=10 → 12 col pack da 6; Gin resta 3.
    const detail = unwrap(await getPickList(tenantId, pickListId));
    expect(detail.list.status).toBe("open");
    expect(detail.zoneName).toBe("Bar Main");
    expect(detail.items).toHaveLength(2);

    const vodkaItem = detail.items.find((i) => i.productId === vodkaId);
    expect(vodkaItem?.requestedQty).toBe(12);
    vodkaItemId = vodkaItem!.id;

    const ginItem = detail.items.find((i) => i.productId === ginId);
    expect(ginItem?.requestedQty).toBe(3);
    ginItemId = ginItem!.id;

    // Cambusa come target ESPLICITO → rifiutata.
    const cambusaTarget = await generatePickLists(tenantId, {
      zoneId: cambusaId,
      origin: "inventory",
      actorUserId: userId,
    });
    expect(cambusaTarget.ok).toBe(false);
    if (cambusaTarget.ok) return;
    expect(cambusaTarget.code).toBe(PICK_LISTS_ERROR_CODES.CAMBUSA_NOT_AUTO_TARGET);

    // Unit: arrotondamento al pack e riconoscimento cambusa.
    expect(roundUpToPack(10, 6)).toBe(12);
    expect(roundUpToPack(0, 6)).toBe(0);
    expect(roundUpToPack(5, null)).toBe(5);
    expect(isCambusaZoneName("Cambusa")).toBe(true);
    expect(isCambusaZoneName("Bar Main")).toBe(false);
  });

  it("la spunta registra il TRANSFER centrale→zona; la doppia spunta è idempotente", async () => {
    // Prima spunta della Vodka: trasferisce 12 pezzi e registra il movimento.
    const first = unwrap(
      await checkPickListItem(tenantId, {
        pickListId,
        itemId: vodkaItemId,
        action: "done",
        actorUserId: userId,
      })
    );
    expect(first.status).toBe("done");
    expect(first.transferredQty).toBe(12);
    expect(first.movementId).toBeTruthy();
    expect(first.idempotent).toBe(false);
    expect(first.listStatus).toBe("open"); // il Gin è ancora pending

    // UN solo movimento TRANSFER della Vodka: centrale → Bar Main, 12 pezzi.
    const transfersAfterFirst = (await listMovements(tenantId, { type: "TRANSFER" })).filter(
      (m) => m.productId === vodkaId
    );
    expect(transfersAfterFirst).toHaveLength(1);
    expect(transfersAfterFirst[0]?.fromZoneId).toBe(mainZoneId);
    expect(transfersAfterFirst[0]?.toZoneId).toBe(barMainId);
    expect(transfersAfterFirst[0]?.quantity).toBe(12);
    expect(transfersAfterFirst[0]?.id).toBe(first.movementId);

    // Giacenze aggiornate: centrale 24−12=12, Bar Main 12.
    expect(await getStockQty(mainZoneId, vodkaId)).toBe(12);
    expect(await getStockQty(barMainId, vodkaId)).toBe(12);

    // Seconda spunta identica: no-op idempotente, nessun nuovo movimento.
    const second = unwrap(
      await checkPickListItem(tenantId, {
        pickListId,
        itemId: vodkaItemId,
        action: "done",
        actorUserId: userId,
      })
    );
    expect(second.idempotent).toBe(true);
    expect(second.status).toBe("done");
    expect(second.transferredQty).toBe(12);
    expect(second.movementId).toBe(first.movementId);

    const transfersAfterSecond = (await listMovements(tenantId, { type: "TRANSFER" })).filter(
      (m) => m.productId === vodkaId
    );
    expect(transfersAfterSecond).toHaveLength(1);
    expect(await getStockQty(mainZoneId, vodkaId)).toBe(12);
    expect(await getStockQty(barMainId, vodkaId)).toBe(12);

    // Spunta del Gin: ultima riga → la distinta si completa.
    const ginDone = unwrap(
      await checkPickListItem(tenantId, {
        pickListId,
        itemId: ginItemId,
        action: "done",
        actorUserId: userId,
      })
    );
    expect(ginDone.transferredQty).toBe(3);
    expect(ginDone.listStatus).toBe("completed");
    expect(await getStockQty(mainZoneId, ginId)).toBe(7);
    expect(await getStockQty(barMainId, ginId)).toBe(3);
  });

  it("l'inventario applica gli scostamenti come rettifiche INVENTARIO nei movimenti", async () => {
    // Foglio di conta: l'atteso è la giacenza registrata dopo i trasferimenti.
    const sheet = unwrap(await getCountSheet(tenantId, barMainId));
    expect(sheet.zoneName).toBe("Bar Main");
    expect(sheet.rows.find((r) => r.productId === vodkaId)?.expectedQty).toBe(12);
    expect(sheet.rows.find((r) => r.productId === ginId)?.expectedQty).toBe(3);

    // Conta: Vodka 8 (delta −4), Gin 3 (invariato).
    const applied = unwrap(
      await applyInventoryCount(tenantId, {
        zoneId: barMainId,
        counts: [
          { productId: vodkaId, countedQty: 8 },
          { productId: ginId, countedQty: 3 },
        ],
        actorUserId: userId,
      })
    );
    expect(applied.applied).toHaveLength(1);
    expect(applied.applied[0]?.productId).toBe(vodkaId);
    expect(applied.applied[0]?.delta).toBe(-4);
    expect(applied.applied[0]?.movementId).toBeTruthy();
    expect(applied.unchanged).toBe(1);
    expect(applied.zoneId).toBe(barMainId);

    // La rettifica è nei movimenti: ADJUSTMENT reason INVENTARIO, 4 pezzi in uscita.
    const adjustments = await listMovements(tenantId, { zoneId: barMainId, type: "ADJUSTMENT" });
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0]?.reason).toBe("INVENTARIO");
    expect(adjustments[0]?.quantity).toBe(4);
    expect(adjustments[0]?.fromZoneId).toBe(barMainId); // in uscita dalla zona
    expect(adjustments[0]?.toZoneId).toBeNull();
    expect(adjustments[0]?.productId).toBe(vodkaId);

    expect(await getStockQty(barMainId, vodkaId)).toBe(8);

    // Ripetere la stessa conta: nessuno scostamento, nessuna nuova rettifica.
    const repeated = unwrap(
      await applyInventoryCount(tenantId, {
        zoneId: barMainId,
        counts: [
          { productId: vodkaId, countedQty: 8 },
          { productId: ginId, countedQty: 3 },
        ],
        actorUserId: userId,
      })
    );
    expect(repeated.applied).toHaveLength(0);
    expect(repeated.unchanged).toBe(2);
    expect(await listMovements(tenantId, { zoneId: barMainId, type: "ADJUSTMENT" })).toHaveLength(1);
  });

  it("conta sotto i pezzi impegnati → RESERVED_CONFLICT e NESSUNA modifica (tutto o niente)", async () => {
    // 2 pezzi di Gin impegnati da un ordine in corso.
    await db
      .update(schema.warehouseStock)
      .set({ qtyReserved: 2, updatedAt: now() })
      .where(
        and(eq(schema.warehouseStock.zoneId, barMainId), eq(schema.warehouseStock.productId, ginId))
      );

    const adjustmentsBefore = await listMovements(tenantId, { zoneId: barMainId, type: "ADJUSTMENT" });

    // Gin contato 1 (< 2 impegnati) e Vodka contata 5: la conta intera fallisce.
    const res = await applyInventoryCount(tenantId, {
      zoneId: barMainId,
      counts: [
        { productId: ginId, countedQty: 1 },
        { productId: vodkaId, countedQty: 5 },
      ],
      actorUserId: userId,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe(INVENTORY_COUNT_ERROR_CODES.RESERVED_CONFLICT);
    expect(res.conflicts).toHaveLength(1);
    expect(res.conflicts?.[0]?.productId).toBe(ginId);
    expect(res.conflicts?.[0]?.countedQty).toBe(1);
    expect(res.conflicts?.[0]?.reserved).toBe(2);

    // Rollback totale: anche la rettifica valida della Vodka NON è stata applicata.
    expect(await getStockQty(barMainId, vodkaId)).toBe(8);
    expect(await getStockQty(barMainId, ginId)).toBe(3);
    const adjustmentsAfter = await listMovements(tenantId, { zoneId: barMainId, type: "ADJUSTMENT" });
    expect(adjustmentsAfter).toHaveLength(adjustmentsBefore.length);

    // Ripulisce l'impegnato per i test successivi.
    await db
      .update(schema.warehouseStock)
      .set({ qtyReserved: 0, updatedAt: now() })
      .where(
        and(eq(schema.warehouseStock.zoneId, barMainId), eq(schema.warehouseStock.productId, ginId))
      );
  });

  it("proposta d'ordine: consumo dall'inventario, gruppi per ultimo fornitore, pack e 3 orizzonti", async () => {
    // Secondo carico Vodka dallo stesso fornitore (l'ultimo prezzo diventa 1100).
    unwrap(
      await createLoad(tenantId, userId, {
        supplierName: "Nobis SRL",
        documentRef: "DDT 3/2026",
        lines: [
          {
            kind: "existing",
            productId: vodkaId,
            quantity: 12,
            unitReceived: "CT",
            quantityUnits: 2,
            packSize: 6,
            unitPriceCents: 1100,
          },
        ],
      })
    );
    // Il Gin cambia fornitore: carico separato da "Beverage Srl" (più recente
    // di "Nobis SRL" → è lui l'ultimo fornitore noto del Gin).
    unwrap(
      await createLoad(tenantId, userId, {
        supplierName: "Beverage Srl",
        documentRef: "DDT 4/2026",
        lines: [
          {
            kind: "existing",
            productId: ginId,
            quantity: 5,
            unitReceived: "BT",
            quantityUnits: 5,
            packSize: null,
            unitPriceCents: 1600,
          },
        ],
      })
    );
    expect(await getStockQty(mainZoneId, vodkaId)).toBe(24);
    expect(await getStockQty(mainZoneId, ginId)).toBe(12);

    // Inventario sul magazzino centrale: Vodka 2 (delta −22), Gin 9 (delta −3).
    // Il consumo emerge dalle conte (il pilota non usa gli ordini ai tavoli).
    const centralCount = unwrap(
      await applyInventoryCount(tenantId, {
        zoneId: mainZoneId,
        counts: [
          { productId: vodkaId, countedQty: 2 },
          { productId: ginId, countedQty: 9 },
        ],
        actorUserId: userId,
      })
    );
    expect(centralCount.applied).toHaveLength(2);

    // Situazione attesa a questo punto:
    // - consumo (rettifiche INVENTARIO in uscita): Vodka 4+22=26, Gin 3;
    // - giacenza totale: Vodka 2 (centrale) + 8 (bar) = 10, Gin 9 + 3 = 12;
    // - proposta: Vodka roundUpToPack(26−10=16, 6)=18; Gin 3−12<0 → 0.
    const horizons: Array<{ horizon: OrderProposalHorizon; days: number }> = [
      { horizon: "week", days: 7 },
      { horizon: "month", days: 30 },
      { horizon: "bimonth", days: 60 },
    ];
    for (const { horizon, days } of horizons) {
      const report = unwrap(await getOrderProposal(tenantId, horizon));
      expect(report.horizon).toBe(horizon);
      expect(report.windowDays).toBe(days);
      // Finestra coerente con l'orizzonte (deterministico: differenza esatta).
      expect(
        new Date(report.windowEnd).getTime() - new Date(report.windowStart).getTime()
      ).toBe(days * 24 * 60 * 60 * 1000);

      // Gruppi per fornitore, con l'ULTIMO fornitore noto per prodotto.
      const nobis = report.groups.find((g) => g.supplierName === "Nobis SRL");
      const beverage = report.groups.find((g) => g.supplierName === "Beverage Srl");
      expect(nobis).toBeDefined();
      expect(beverage).toBeDefined();

      const vodkaItem = nobis?.items.find((i) => i.productId === vodkaId);
      expect(vodkaItem).toBeDefined();
      // Il consumo include la rettifica d'inventario del test precedente (−4).
      expect(vodkaItem?.consumedQty).toBeGreaterThanOrEqual(4);
      expect(vodkaItem?.consumedQty).toBe(26);
      expect(vodkaItem?.stockTotalQty).toBe(10);
      expect(vodkaItem?.packSize).toBe(6);
      expect(vodkaItem?.proposedQty).toBe(18); // 16 arrotondati per eccesso al pack 6
      expect(vodkaItem?.lastUnitPriceCents).toBe(1100);

      // Gin sotto "Beverage Srl": stock ≥ consumo → proposta 0.
      const ginItem = beverage?.items.find((i) => i.productId === ginId);
      expect(ginItem).toBeDefined();
      expect(ginItem?.consumedQty).toBe(3);
      expect(ginItem?.stockTotalQty).toBe(12);
      expect(ginItem?.proposedQty).toBe(0);
      expect(ginItem?.lastUnitPriceCents).toBe(1600);

      // Invariante su OGNI item: proposta = roundUpToPack(consumo − stock), mai negativa.
      for (const group of report.groups) {
        for (const item of group.items) {
          expect(item.proposedQty).toBe(roundUpToPack(item.consumedQty - item.stockTotalQty, item.packSize));
          expect(item.proposedQty).toBeGreaterThanOrEqual(0);
        }
      }
      expect(report.totalProposedQty).toBe(18);
    }
  });

  it("i PDF brandizzati sono PDF validi con wordmark Tavò e dicitura «Generato da Tavò»", () => {
    const pdf = buildTextPdf(
      buildBrandedReportLines({
        clubName: "Club Test",
        title: "Distinta di prelievo — Bar Main",
        sections: [{ rows: [{ text: "12× Vodka Pack (2 cartoni da 6)" }] }],
      })
    );

    expect(pdf).toBeInstanceOf(Uint8Array);
    expect(pdf.byteLength).toBeGreaterThan(500);
    // Magic bytes del formato PDF.
    expect(Buffer.from(pdf.subarray(0, 5)).toString("latin1")).toBe("%PDF-");

    // Il contenuto (WinAnsi ≈ latin1) porta il wordmark e la dicitura di branding.
    const decoded = Buffer.from(pdf).toString("latin1");
    expect(decoded).toContain("TAV");
    expect(decoded).toContain("Generato da Tav");
  });
});
