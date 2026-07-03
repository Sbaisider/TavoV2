/**
 * Carico magazzino con U.M./pack (migration 0057): il carico salva i PEZZI
 * singoli (10 CT × 24 = 240) in warehouse_stock e traccia U.M./pack/prezzo in
 * stock_load_items. Prodotto inline eredita packSize + volumeLabel.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { createLoad } from "@/services/stock-loads.service";
import { ensureMainWarehouse } from "@/services/warehouse.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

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

describe("carico magazzino — U.M./pack/prezzo (migration 0057)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  it("10 CT × 24 → 240 pezzi in stock; load_item traccia U.M./pack/prezzo", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();
    const t = now();

    // Categoria richiesta per prodotto inline.
    await db.insert(schema.productCategories).values({
      id: crypto.randomUUID(),
      tenantId: fx.tenantId,
      name: "Energy",
      active: true,
      sortOrder: 0,
      createdAt: t,
      updatedAt: t,
    });

    // Prodotto esistente (Eristoff 1L), caricato come 30 BT.
    const eristoffId = crypto.randomUUID();
    await db.insert(schema.products).values({
      id: eristoffId,
      tenantId: fx.tenantId,
      name: "Eristoff",
      category: "bottiglie",
      defaultPriceCents: 0,
      volumeLabel: "1L",
      createdAt: t,
      updatedAt: t,
    });

    const mainRes = await ensureMainWarehouse(fx.tenantId);
    expect(mainRes.ok).toBe(true);
    if (!mainRes.ok) return;
    const mainZoneId = mainRes.data.id;

    const res = await createLoad(fx.tenantId, userId, {
      supplierName: "Fornitore Test",
      documentRef: "DDT 1/2026",
      lines: [
        // Eristoff 30 BT (pezzi = 30, no pack).
        {
          kind: "existing",
          productId: eristoffId,
          quantity: 30,
          unitReceived: "BT",
          quantityUnits: 30,
          packSize: null,
          unitPriceCents: 990,
        },
        // Red Bull nuovo prodotto: 10 CT × 24 = 240 pezzi.
        {
          kind: "new",
          newProduct: {
            name: "Red Bull Energy Drink",
            category: "Energy",
            volumeLabel: "25cl",
            packSize: 24,
          },
          quantity: 240,
          unitReceived: "CT",
          quantityUnits: 10,
          packSize: 24,
          unitPriceCents: 2555,
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Stock centrale: Eristoff 30, Red Bull 240 PEZZI.
    const eristoffStock = await db
      .select()
      .from(schema.warehouseStock)
      .where(and(eq(schema.warehouseStock.zoneId, mainZoneId), eq(schema.warehouseStock.productId, eristoffId)));
    expect(eristoffStock[0]?.quantity).toBe(30);

    const redbull = await db
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.tenantId, fx.tenantId), eq(schema.products.name, "Red Bull Energy Drink")));
    expect(redbull[0]?.packSize).toBe(24);
    expect(redbull[0]?.volumeLabel).toBe("25cl");
    const redbullStock = await db
      .select()
      .from(schema.warehouseStock)
      .where(and(eq(schema.warehouseStock.zoneId, mainZoneId), eq(schema.warehouseStock.productId, redbull[0]!.id)));
    expect(redbullStock[0]?.quantity).toBe(240);

    // stock_load_items: traccia U.M./pack/prezzo, quantity = pezzi.
    const items = await db
      .select()
      .from(schema.stockLoadItems)
      .where(eq(schema.stockLoadItems.loadId, res.data.id));
    const rb = items.find((i) => i.productId === redbull[0]!.id);
    expect(rb?.quantity).toBe(240);
    expect(rb?.unitReceived).toBe("CT");
    expect(rb?.quantityUnits).toBe(10);
    expect(rb?.packSize).toBe(24);
    expect(rb?.unitPriceCents).toBe(2555);

    const er = items.find((i) => i.productId === eristoffId);
    expect(er?.quantity).toBe(30);
    expect(er?.unitReceived).toBe("BT");
    expect(er?.packSize).toBeNull();
  });

  it("categoria nuova (proposta OCR) viene creata in automatico, non più errore", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const userId = await seedUser();

    // Il club NON ha la categoria "Vodka". Prima dava BAD_REQUEST; ora la crea.
    const before = await db
      .select()
      .from(schema.productCategories)
      .where(
        and(
          eq(schema.productCategories.tenantId, fx.tenantId),
          eq(schema.productCategories.name, "Vodka")
        )
      );
    expect(before.length).toBe(0);

    const res = await createLoad(fx.tenantId, userId, {
      supplierName: "Fornitore",
      documentRef: "DDT 2/2026",
      lines: [
        {
          kind: "new",
          newProduct: { name: "Eristoff", category: "Vodka", volumeLabel: "1 L" },
          quantity: 30,
          unitReceived: "BT",
          quantityUnits: 30,
          packSize: null,
          unitPriceCents: 990,
        },
      ],
    });
    expect(res.ok).toBe(true);

    // Categoria creata + attiva.
    const after = await db
      .select()
      .from(schema.productCategories)
      .where(
        and(
          eq(schema.productCategories.tenantId, fx.tenantId),
          eq(schema.productCategories.name, "Vodka")
        )
      );
    expect(after.length).toBe(1);
    expect(after[0]?.active).toBe(true);

    // Prodotto creato con quella categoria.
    const prod = await db
      .select()
      .from(schema.products)
      .where(
        and(eq(schema.products.tenantId, fx.tenantId), eq(schema.products.name, "Eristoff"))
      );
    expect(prod[0]?.category).toBe("Vodka");
  });
});
