/**
 * TS-2.4 punto 6 — Aggiustamento standard via AI (`inventory.par_adjust`):
 * guardia sui dati minimi, filtro difensivo sulle proposte, mappa errori
 * gateway e audit dell'applicazione con ai_request_id (G-08).
 * Il gateway è iniettato via `runFn`: nessun provider reale nei test.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { suggestZoneStandards } from "@/services/par-adjust.service";
import { setZoneStandards } from "@/services/zone-standards.service";
import { ensureMainWarehouse, createZone } from "@/services/warehouse.service";
import * as stockMovementsRepo from "@/repos/stock-movements.repo";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";
import type { AiRunArgs, AiRunResult } from "@/modules/core/ai/gateway";

const now = () => new Date().toISOString();

// Date relative a oggi: i movimenti devono cadere dentro la finestra di
// osservazione del servizio (OBSERVATION_DAYS), altrimenti la guardia sui dati
// minimi scatta e il test scade col passare del tempo.
const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

async function seedUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: `par-${id.slice(0, 8)}@test.local`,
    passwordHash: "x",
    displayName: "Gestore",
    createdAt: now(),
  });
  return id;
}

describe("aggiustamento standard via AI (TS-2.4 punto 6)", () => {
  let tenantId = "";
  let userId = "";
  let zoneId = "";
  let productId = "";

  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    tenantId = fx.tenantId;
    userId = await seedUser();

    const mainRes = await ensureMainWarehouse(tenantId);
    if (!mainRes.ok) throw new Error("main warehouse");
    const locationId = mainRes.data.locationId;
    const zoneRes = await createZone(tenantId, { locationId, name: "Bar Par" });
    if (!zoneRes.ok) throw new Error("zone");
    zoneId = zoneRes.data.id;

    productId = crypto.randomUUID();
    await db.insert(schema.products).values({
      id: productId,
      tenantId,
      name: "Vodka Par",
      category: "Vodka",
      defaultPriceCents: 0,
      volumeLabel: "70cl",
      packSize: 6,
      createdAt: now(),
      updatedAt: now(),
    });
    const std = await setZoneStandards(tenantId, zoneId, [
      { productId, standardQty: 6 },
    ]);
    expect(std.ok).toBe(true);
  });

  function fakeRun(result: AiRunResult<unknown>): <T>(args: AiRunArgs<T>) => Promise<AiRunResult<T>> {
    return async <T>(_args: AiRunArgs<T>) => result as AiRunResult<T>;
  }

  it("con meno di 3 serate con consumi risponde INSUFFICIENT_DATA senza chiamare il gateway", async () => {
    let called = 0;
    const res = await suggestZoneStandards(
      tenantId,
      { zoneId, userId, requestId: "req-par-1" },
      async <T>(_args: AiRunArgs<T>): Promise<AiRunResult<T>> => {
        called += 1;
        throw new Error("non deve essere chiamato");
      }
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("INSUFFICIENT_DATA");
    expect(called).toBe(0);
  });

  it("con 3 giorni di consumi propone, filtrando i prodotti sconosciuti", async () => {
    // 3 giorni distinti di uscite dalla zona (rettifiche inventario).
    for (let day = 1; day <= 3; day++) {
      stockMovementsRepo.insertSync({
        tenantId,
        type: "ADJUSTMENT",
        productId,
        fromZoneId: zoneId,
        toZoneId: null,
        quantity: 4 + day,
        reason: "INVENTARIO",
        note: null,
        sourceType: null,
        sourceId: null,
        actorUserId: userId,
        createdAt: daysAgo(day),
      });
    }

    const aiRequestId = crypto.randomUUID();
    const res = await suggestZoneStandards(
      tenantId,
      { zoneId, userId, requestId: "req-par-2" },
      fakeRun({
        ok: true,
        data: {
          proposals: [
            {
              productId,
              productName: "Vodka Par 70cl",
              currentStandardQty: 6,
              suggestedStandardQty: 12,
              reason: "Fino a 7 pezzi a serata: 6 sono giusti giusti",
            },
            {
              // Prodotto inventato dal modello: deve sparire.
              productId: crypto.randomUUID(),
              productName: "Prodotto Fantasma",
              currentStandardQty: 0,
              suggestedStandardQty: 99,
              reason: "inventato",
            },
          ],
          summary: "Alza la vodka.",
        },
        aiRequestId,
        provider: "fake",
        model: "text.standard",
        usage: { tokensIn: 1, tokensOut: 1 },
        costMicros: 1,
      })
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.aiRequestId).toBe(aiRequestId);
    expect(res.data.result.proposals).toHaveLength(1);
    expect(res.data.result.proposals[0].productId).toBe(productId);
    expect(res.data.result.proposals[0].suggestedStandardQty).toBe(12);
  });

  it("mappa i codici del gateway sui codici di dominio", async () => {
    const res = await suggestZoneStandards(
      tenantId,
      { zoneId, userId, requestId: "req-par-3" },
      fakeRun({
        ok: false,
        code: "AI_CONSENT_REQUIRED",
        message: "interno",
        aiRequestId: null,
      })
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("AI_CONSENT_REQUIRED");
      // Il messaggio è quello di dominio, mai quello interno del gateway.
      expect(res.message).not.toBe("interno");
    }
  });

  it("l'applicazione con aiRequestId lascia l'evento di audit (G-08)", async () => {
    const aiRequestId = crypto.randomUUID();
    const res = await setZoneStandards(
      tenantId,
      zoneId,
      [{ productId, standardQty: 12 }],
      { aiRequestId, actorUserId: userId }
    );
    expect(res.ok).toBe(true);

    // recordPlatformEvent è best-effort async: piccola attesa deterministica.
    await new Promise((r) => setTimeout(r, 50));
    const rows = await db
      .select()
      .from(schema.auditLog)
      .where(
        and(
          eq(schema.auditLog.tenantId, tenantId),
          eq(schema.auditLog.action, "zone_standards.ai_applied")
        )
      );
    expect(rows).toHaveLength(1);
    const meta = JSON.parse(rows[0].metaJson ?? "{}") as { aiRequestId?: string };
    expect(meta.aiRequestId).toBe(aiRequestId);

    // Lo standard è davvero cambiato.
    const std = await db
      .select()
      .from(schema.zoneProductStandards)
      .where(
        and(
          eq(schema.zoneProductStandards.zoneId, zoneId),
          eq(schema.zoneProductStandards.productId, productId)
        )
      );
    const active = std.filter((s) => s.deletedAt === null);
    expect(active).toHaveLength(1);
    expect(active[0].standardQty).toBe(12);
  });
});
