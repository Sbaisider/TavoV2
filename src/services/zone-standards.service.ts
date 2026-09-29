import "server-only";
/**
 * Standard per zona (TS-2.4 punto 1): quante bottiglie ogni bar deve avere a
 * inizio serata. Gli standard alimentano la distinta di prelievo
 * (pick-lists.service.ts): delta = standard − giacenza della zona.
 */
import * as warehouseZonesRepo from "@/repos/warehouse-zones.repo";
import * as productsRepo from "@/repos/products.repo";
import * as standardsRepo from "@/repos/zone-product-standards.repo";
import type { StandardWithProduct } from "@/repos/zone-product-standards.repo";

export const ZONE_STANDARDS_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  ZONE_NOT_FOUND: "ZONE_NOT_FOUND",
  PRODUCT_NOT_FOUND: "PRODUCT_NOT_FOUND",
  CANNOT_TARGET_MAIN_WAREHOUSE: "CANNOT_TARGET_MAIN_WAREHOUSE",
} as const;

export type ZoneStandardsErrorCode =
  (typeof ZONE_STANDARDS_ERROR_CODES)[keyof typeof ZONE_STANDARDS_ERROR_CODES];

export function getHttpStatusForZoneStandardsErrorCode(code: ZoneStandardsErrorCode): number {
  switch (code) {
    case ZONE_STANDARDS_ERROR_CODES.BAD_REQUEST:
      return 400;
    case ZONE_STANDARDS_ERROR_CODES.ZONE_NOT_FOUND:
    case ZONE_STANDARDS_ERROR_CODES.PRODUCT_NOT_FOUND:
      return 404;
    case ZONE_STANDARDS_ERROR_CODES.CANNOT_TARGET_MAIN_WAREHOUSE:
      return 409;
    default:
      return 500;
  }
}

type Failure = { ok: false; code: ZoneStandardsErrorCode; message: string };

const STANDARD_QTY_MAX = 1_000_000;
const ENTRIES_MAX = 500;

/** Standard attivi della zona, col prodotto joinato. */
export async function listZoneStandards(
  tenantId: string,
  zoneId: string
): Promise<{ ok: true; data: StandardWithProduct[] } | Failure> {
  const zone = await warehouseZonesRepo.getByIdAndTenant(zoneId, tenantId);
  if (!zone) {
    return { ok: false, code: ZONE_STANDARDS_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
  }
  const data = await standardsRepo.listByZone(tenantId, zoneId);
  return { ok: true, data };
}

export type StandardEntry = { productId: string; standardQty: number | null };

/**
 * Imposta in blocco gli standard di una zona. `standardQty: null` rimuove lo
 * standard (soft delete). Il magazzino centrale è la sorgente dei prelievi e
 * non può avere standard.
 */
export async function setZoneStandards(
  tenantId: string,
  zoneId: string,
  entries: StandardEntry[]
): Promise<{ ok: true; data: { updated: number } } | Failure> {
  const zone = await warehouseZonesRepo.getByIdAndTenant(zoneId, tenantId);
  if (!zone) {
    return { ok: false, code: ZONE_STANDARDS_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
  }
  if (zone.isMainWarehouse) {
    return {
      ok: false,
      code: ZONE_STANDARDS_ERROR_CODES.CANNOT_TARGET_MAIN_WAREHOUSE,
      message: "Il magazzino centrale è la sorgente dei prelievi: non può avere standard",
    };
  }
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > ENTRIES_MAX) {
    return {
      ok: false,
      code: ZONE_STANDARDS_ERROR_CODES.BAD_REQUEST,
      message: `Servono da 1 a ${ENTRIES_MAX} righe standard`,
    };
  }

  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry.productId !== "string" || entry.productId.length === 0) {
      return { ok: false, code: ZONE_STANDARDS_ERROR_CODES.BAD_REQUEST, message: "productId mancante" };
    }
    if (seen.has(entry.productId)) {
      return {
        ok: false,
        code: ZONE_STANDARDS_ERROR_CODES.BAD_REQUEST,
        message: "Prodotto ripetuto nelle righe standard",
      };
    }
    seen.add(entry.productId);
    const qty = entry.standardQty;
    if (qty !== null && (!Number.isInteger(qty) || qty < 0 || qty > STANDARD_QTY_MAX)) {
      return {
        ok: false,
        code: ZONE_STANDARDS_ERROR_CODES.BAD_REQUEST,
        message: `standardQty deve essere un intero tra 0 e ${STANDARD_QTY_MAX}, o null per rimuovere`,
      };
    }
  }

  // Tutti i prodotti devono esistere nel tenant (validazione prima delle scritture).
  for (const entry of entries) {
    const product = await productsRepo.getByIdAndTenant(entry.productId, tenantId);
    if (!product) {
      return {
        ok: false,
        code: ZONE_STANDARDS_ERROR_CODES.PRODUCT_NOT_FOUND,
        message: "Prodotto non trovato",
      };
    }
  }

  let updated = 0;
  for (const entry of entries) {
    await standardsRepo.upsertStandard({
      tenantId,
      zoneId,
      productId: entry.productId,
      standardQty: entry.standardQty,
    });
    updated += 1;
  }
  return { ok: true, data: { updated } };
}
