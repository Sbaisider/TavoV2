/**
 * ME-A / ME-B (polish Pagina Menù): modifica prezzi in blocco + riordino voci.
 *
 * - bulkUpdateMenuItemPrices: aggiorna N prezzi in un'unica transazione, rifiuta
 *   l'intero batch se un id è estraneo al menù (no update parziali), valida i prezzi.
 * - reorderMenuItems: persiste menu_items.sort_order come permutazione esatta delle
 *   voci, rifiuta liste incomplete/estranee. listByMenuId riflette il nuovo ordine.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import * as menuItemsService from "@/services/menu-items.service";
import { seedTenantLocationsOpenEventAndVenueTables } from "./reservations-domain.fixtures";

const now = () => new Date().toISOString();

async function seedMenu(tenantId: string, opts: { archived?: boolean } = {}): Promise<string> {
  const id = crypto.randomUUID();
  const t = now();
  await db.insert(schema.menus).values({
    id,
    tenantId,
    name: `Menu ${id.slice(0, 6)}`,
    isActive: false,
    sortOrder: 0,
    archivedAt: opts.archived ? t : null,
    createdAt: t,
    updatedAt: t,
  });
  return id;
}

async function seedProduct(tenantId: string, name: string, sortOrder: number): Promise<string> {
  const id = crypto.randomUUID();
  const t = now();
  await db.insert(schema.products).values({
    id,
    tenantId,
    name,
    category: "bottiglie",
    defaultPriceCents: 1000,
    sortOrder,
    createdAt: t,
    updatedAt: t,
  });
  return id;
}

/** Crea menù + N voci (prezzo iniziale 1000+i*1000), ritorna gli id voce nell'ordine d'inserimento. */
async function seedMenuWithItems(
  tenantId: string,
  count: number,
  opts: { archived?: boolean } = {}
): Promise<{ menuId: string; itemIds: string[] }> {
  const menuId = await seedMenu(tenantId);
  const itemIds: string[] = [];
  for (let i = 0; i < count; i++) {
    const productId = await seedProduct(tenantId, `P${String.fromCharCode(65 + i)}`, i);
    const added = await menuItemsService.addMenuItem(tenantId, menuId, {
      productId,
      priceCents: 1000 + i * 1000,
    });
    expect(added.ok).toBe(true);
    if (!added.ok) throw new Error("seed item failed");
    itemIds.push(added.data.id);
  }
  if (opts.archived) {
    await db
      .update(schema.menus)
      .set({ archivedAt: now(), isActive: false })
      .where(eq(schema.menus.id, menuId));
  }
  return { menuId, itemIds };
}

async function priceOf(itemId: string): Promise<number | undefined> {
  const row = await db.query.menuItems.findFirst({ where: eq(schema.menuItems.id, itemId) });
  return row?.priceCents;
}

describe("menu items admin — bulk price + reorder (ME-A/ME-B)", () => {
  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? "";
    if (!url.includes("tavo-reservations-integration")) {
      throw new Error("Expected DATABASE_URL from vitest-setup.");
    }
  });

  /* ---------------- ME-A bulk price ---------------- */

  it("bulk price aggiorna più voci in modo atomico e lascia intatte le altre", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { menuId, itemIds } = await seedMenuWithItems(fx.tenantId, 3);

    const res = await menuItemsService.bulkUpdateMenuItemPrices(fx.tenantId, menuId, [
      { itemId: itemIds[0], priceCents: 555 },
      { itemId: itemIds[2], priceCents: 777 },
    ]);
    expect(res.ok).toBe(true);

    expect(await priceOf(itemIds[0])).toBe(555);
    expect(await priceOf(itemIds[1])).toBe(2000); // invariato
    expect(await priceOf(itemIds[2])).toBe(777);
  });

  it("bulk price rifiuta l'intero batch se un id è di un altro menù (nessuna scrittura)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const a = await seedMenuWithItems(fx.tenantId, 1);
    const b = await seedMenuWithItems(fx.tenantId, 1);

    const res = await menuItemsService.bulkUpdateMenuItemPrices(fx.tenantId, a.menuId, [
      { itemId: a.itemIds[0], priceCents: 111 },
      { itemId: b.itemIds[0], priceCents: 222 }, // estraneo al menù A
    ]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("BAD_REQUEST");

    // Nessuna scrittura parziale: entrambe le voci restano al prezzo iniziale (1000).
    expect(await priceOf(a.itemIds[0])).toBe(1000);
    expect(await priceOf(b.itemIds[0])).toBe(1000);
  });

  it("bulk price rifiuta prezzi non validi senza scrivere", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { menuId, itemIds } = await seedMenuWithItems(fx.tenantId, 2);

    const neg = await menuItemsService.bulkUpdateMenuItemPrices(fx.tenantId, menuId, [
      { itemId: itemIds[0], priceCents: -5 },
    ]);
    expect(neg.ok).toBe(false);
    if (!neg.ok) expect(neg.code).toBe("BAD_REQUEST");

    const frac = await menuItemsService.bulkUpdateMenuItemPrices(fx.tenantId, menuId, [
      { itemId: itemIds[0], priceCents: 12.5 },
    ]);
    expect(frac.ok).toBe(false);

    expect(await priceOf(itemIds[0])).toBe(1000); // intatto
  });

  it("bulk price su menù archiviato → MENU_ARCHIVED", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { menuId, itemIds } = await seedMenuWithItems(fx.tenantId, 1, { archived: true });

    const res = await menuItemsService.bulkUpdateMenuItemPrices(fx.tenantId, menuId, [
      { itemId: itemIds[0], priceCents: 999 },
    ]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("MENU_ARCHIVED");
    expect(await priceOf(itemIds[0])).toBe(1000);
  });

  /* ---------------- ME-B reorder ---------------- */

  it("reorder persiste sort_order e cambia l'ordine di listMenuItems", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { menuId, itemIds } = await seedMenuWithItems(fx.tenantId, 3);

    // Ordine iniziale: come inserito (sort_order 0,1,2).
    const before = await menuItemsService.listMenuItems(menuId);
    expect(before.map((i) => i.id)).toEqual(itemIds);

    const newOrder = [itemIds[2], itemIds[0], itemIds[1]];
    const res = await menuItemsService.reorderMenuItems(fx.tenantId, menuId, newOrder);
    expect(res.ok).toBe(true);

    const after = await menuItemsService.listMenuItems(menuId);
    expect(after.map((i) => i.id)).toEqual(newOrder);
    expect(after.map((i) => i.sortOrder)).toEqual([0, 1, 2]);
  });

  it("reorder rifiuta una lista incompleta (manca una voce)", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { menuId, itemIds } = await seedMenuWithItems(fx.tenantId, 3);

    const res = await menuItemsService.reorderMenuItems(fx.tenantId, menuId, [itemIds[0], itemIds[1]]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("BAD_REQUEST");

    // Ordine invariato.
    const after = await menuItemsService.listMenuItems(menuId);
    expect(after.map((i) => i.id)).toEqual(itemIds);
  });

  it("reorder rifiuta un id estraneo / duplicato", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { menuId, itemIds } = await seedMenuWithItems(fx.tenantId, 2);

    const foreign = await menuItemsService.reorderMenuItems(fx.tenantId, menuId, [
      itemIds[0],
      crypto.randomUUID(),
    ]);
    expect(foreign.ok).toBe(false);

    const dup = await menuItemsService.reorderMenuItems(fx.tenantId, menuId, [itemIds[0], itemIds[0]]);
    expect(dup.ok).toBe(false);
  });

  it("reorder su menù archiviato → MENU_ARCHIVED", async () => {
    const fx = await seedTenantLocationsOpenEventAndVenueTables();
    const { menuId, itemIds } = await seedMenuWithItems(fx.tenantId, 2, { archived: true });

    const res = await menuItemsService.reorderMenuItems(fx.tenantId, menuId, [itemIds[1], itemIds[0]]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("MENU_ARCHIVED");
  });
});
