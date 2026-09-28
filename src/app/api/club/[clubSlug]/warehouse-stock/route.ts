import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as warehouseZonesRepo from "@/repos/warehouse-zones.repo";
import * as warehouseStockRepo from "@/repos/warehouse-stock.repo";
import * as menusRepo from "@/repos/menus.repo";
import * as menuItemsRepo from "@/repos/menu-items.repo";

/**
 * GET /api/club/[clubSlug]/warehouse-stock?zoneId=...
 *
 * Stock disponibile per una zona, usato dal composer ordini per il dropdown prodotti.
 * Per ogni riga: nome, categoria, volumeLabel, immagine, prezzo unitario (snapshot),
 * available = quantity - qty_reserved. Esclusi prodotti archiviati (productActive=false).
 *
 * Visibile a qualunque membership del tenant. La zona deve appartenere allo stesso tenant.
 */
export const GET = withTenantRoute<{ clubSlug: string }>({}, async (request, ctx) => {
  const zoneId = request.nextUrl.searchParams.get("zoneId")?.trim() ?? "";
  if (!zoneId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Query zoneId obbligatoria", ctx.requestId),
      { status: 400 }
    );
  }

  // La zona deve esistere e appartenere al tenant (tenant scoping).
  const zone = await warehouseZonesRepo.getByIdAndTenant(zoneId, ctx.tenant.id);
  if (!zone) {
    return NextResponse.json(
      jsonErrorStructured("ZONE_NOT_FOUND", "Zona non trovata", ctx.requestId),
      { status: 404 }
    );
  }

  // Ondata 2C (2026-06-02): se il chiamante passa ?menuVisibleOnly=1 (composer ordini)
  // filtra per menu_items del menù attivo del tenant + sostituisce defaultPriceCents
  // con menu_items.price_cents (snapshot prezzo della voce menù). Altri consumer
  // (StockTransferModal, UI Magazzino) chiamano senza il flag e ricevono tutto lo
  // stock attivo del catalogo, con defaultPriceCents da products (non rilevante per loro).
  const menuVisibleOnly = request.nextUrl.searchParams.get("menuVisibleOnly") === "1";

  let menuItemsByProductId: Map<string, { priceCents: number; menuItemId: string }> | null = null;
  if (menuVisibleOnly) {
    const activeMenu = await menusRepo.getActiveByTenantId(ctx.tenant.id);
    if (!activeMenu) {
      // Niente menù attivo → composer non può proporre nessun prodotto.
      // Risposta: data vuota + codice diagnostico nell'envelope (success vuoto è meno
      // verboso ma il composer non saprebbe distinguere "zona vuota" da "no menù").
      return NextResponse.json(
        jsonErrorStructured(
          "NO_ACTIVE_MENU",
          "Nessun menù attivo per questo club. Attiva un menù dalla pagina Menù.",
          ctx.requestId
        ),
        { status: 409 }
      );
    }
    const items = await menuItemsRepo.listByMenuId(activeMenu.id);
    menuItemsByProductId = new Map();
    for (const it of items) {
      if (it.isVisible && it.productActive) {
        menuItemsByProductId.set(it.productId, { priceCents: it.priceCents, menuItemId: it.id });
      }
    }
  }

  const rows = await warehouseStockRepo.listByZoneId(zoneId);
  // Esclude prodotti archiviati e mappa al payload UI con `available` precalcolato.
  const data = rows
    .filter((r) => r.productActive)
    .filter((r) => (menuItemsByProductId ? menuItemsByProductId.has(r.productId) : true))
    .map((r) => {
      const menuOverride = menuItemsByProductId?.get(r.productId);
      return {
        productId: r.productId,
        productName: r.productName,
        productCategory: r.productCategory,
        productVolumeLabel: r.productVolumeLabel,
        productImageUrl: r.productImageUrl,
        // Snapshot prezzo viene da menu_items se attivo il filtro menù; fallback su products.
        defaultPriceCents: menuOverride ? menuOverride.priceCents : r.productDefaultPriceCents,
        quantity: r.quantity,
        qtyReserved: r.qtyReserved,
        available: r.quantity - r.qtyReserved,
      };
    });

  return NextResponse.json(jsonSuccess(data, ctx.requestId));
});
