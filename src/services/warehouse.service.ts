import "server-only";
import * as warehouseZonesRepo from "@/repos/warehouse-zones.repo";
import * as warehouseStockRepo from "@/repos/warehouse-stock.repo";
import * as locationsRepo from "@/repos/locations.repo";
import * as productsRepo from "@/repos/products.repo";
import * as stockMovementsRepo from "@/repos/stock-movements.repo";
import type { WarehouseZone } from "@/db/schema";
import type { StockWithProduct } from "@/repos/warehouse-stock.repo";

// --- Error codes ---
export const WAREHOUSE_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  ZONE_NOT_FOUND: "ZONE_NOT_FOUND",
  PRODUCT_NOT_FOUND: "PRODUCT_NOT_FOUND",
  LOCATION_NOT_FOUND: "LOCATION_NOT_FOUND",
  NO_LOCATION_AVAILABLE: "NO_LOCATION_AVAILABLE",
  DUPLICATE_ZONE_NAME: "DUPLICATE_ZONE_NAME",
  INSUFFICIENT_STOCK: "INSUFFICIENT_STOCK",
  CANNOT_MODIFY_MAIN_WAREHOUSE: "CANNOT_MODIFY_MAIN_WAREHOUSE",
  MAIN_WAREHOUSE_NOT_INITIALIZED: "MAIN_WAREHOUSE_NOT_INITIALIZED",
  ZONE_NOT_EMPTY: "ZONE_NOT_EMPTY",
  SAME_ZONE: "SAME_ZONE",
  LOCATION_MISMATCH: "LOCATION_MISMATCH",
  PRODUCT_ARCHIVED: "PRODUCT_ARCHIVED",
} as const;

export type WarehouseErrorCode =
  (typeof WAREHOUSE_ERROR_CODES)[keyof typeof WAREHOUSE_ERROR_CODES];

export function getHttpStatusForWarehouseErrorCode(code: WarehouseErrorCode): number {
  switch (code) {
    case WAREHOUSE_ERROR_CODES.BAD_REQUEST:
      return 400;
    case WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND:
    case WAREHOUSE_ERROR_CODES.PRODUCT_NOT_FOUND:
    case WAREHOUSE_ERROR_CODES.LOCATION_NOT_FOUND:
    case WAREHOUSE_ERROR_CODES.MAIN_WAREHOUSE_NOT_INITIALIZED:
      return 404;
    case WAREHOUSE_ERROR_CODES.NO_LOCATION_AVAILABLE:
    case WAREHOUSE_ERROR_CODES.CANNOT_MODIFY_MAIN_WAREHOUSE:
      return 409;
    case WAREHOUSE_ERROR_CODES.DUPLICATE_ZONE_NAME:
    case WAREHOUSE_ERROR_CODES.INSUFFICIENT_STOCK:
    case WAREHOUSE_ERROR_CODES.ZONE_NOT_EMPTY:
    case WAREHOUSE_ERROR_CODES.SAME_ZONE:
    case WAREHOUSE_ERROR_CODES.LOCATION_MISMATCH:
    case WAREHOUSE_ERROR_CODES.PRODUCT_ARCHIVED:
      return 409;
    default:
      return 500;
  }
}

// --- Validazione payload ---

const ZONE_NAME_MIN = 1;
const ZONE_NAME_MAX = 50;

function validateZoneName(name: unknown): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof name !== "string") return { ok: false, message: "Il nome è obbligatorio" };
  const trimmed = name.trim();
  if (trimmed.length < ZONE_NAME_MIN) return { ok: false, message: "Il nome è obbligatorio" };
  if (trimmed.length > ZONE_NAME_MAX) return { ok: false, message: `Il nome non può superare ${ZONE_NAME_MAX} caratteri` };
  return { ok: true, value: trimmed };
}

function validateQuantity(value: unknown, label: string): { ok: true; value: number } | { ok: false; message: string } {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { ok: false, message: `${label} deve essere un numero intero` };
  }
  if (value < 1) return { ok: false, message: `${label} deve essere ≥ 1` };
  return { ok: true, value };
}

// --- Use cases ---

/**
 * Idempotente: garantisce l'esistenza del magazzino centrale per il tenant.
 * Se già esiste, lo ritorna. Altrimenti lo crea sulla prima location del tenant.
 * Se il tenant non ha location → NO_LOCATION_AVAILABLE.
 */
export async function ensureMainWarehouse(
  tenantId: string
): Promise<
  | { ok: true; data: WarehouseZone }
  | { ok: false; code: WarehouseErrorCode; message: string }
> {
  const existing = await warehouseZonesRepo.findMainWarehouse(tenantId);
  if (existing) return { ok: true, data: existing };

  const locations = await locationsRepo.listByTenantId(tenantId);
  const firstLocation = locations[0];
  if (!firstLocation) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.NO_LOCATION_AVAILABLE,
      message: "Il club non ha ancora una sede: crea una sede prima di usare il Magazzino",
    };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await warehouseZonesRepo.insertZone({
    id,
    tenantId,
    locationId: firstLocation.id,
    name: "Magazzino centrale",
    activeForOrders: false, // i camerieri non vendono dal centrale
    isMainWarehouse: true,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  });

  const created = await warehouseZonesRepo.findMainWarehouse(tenantId);
  if (!created) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.MAIN_WAREHOUSE_NOT_INITIALIZED,
      message: "Errore inizializzazione magazzino centrale",
    };
  }
  return { ok: true, data: created };
}

/** Lista zone fisiche del tenant. Per default esclude il magazzino centrale. */
export async function listZones(
  tenantId: string,
  opts: { locationId?: string; activeForOrdersOnly?: boolean; includeMainWarehouse?: boolean } = {}
): Promise<WarehouseZone[]> {
  const all = await warehouseZonesRepo.listByTenantId(tenantId, {
    includeMainWarehouse: opts.includeMainWarehouse ?? false,
    locationId: opts.locationId,
  });
  if (!opts.activeForOrdersOnly) return all;
  return all.filter((z) => z.isMainWarehouse || z.activeForOrders);
}

/** Detail di una zona + suo stock. Funziona anche per il magazzino centrale. */
export async function getZoneWithStock(
  tenantId: string,
  zoneId: string
): Promise<
  | { ok: true; data: { zone: WarehouseZone; stock: StockWithProduct[] } }
  | { ok: false; code: WarehouseErrorCode; message: string }
> {
  const zone = await warehouseZonesRepo.getByIdAndTenant(zoneId, tenantId);
  if (!zone) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
  }
  const stock = await warehouseStockRepo.listByZoneId(zoneId);
  return { ok: true, data: { zone, stock } };
}

/** Lista stock del magazzino centrale del tenant (per dropdown smistamento). */
export async function getMainWarehouseStock(
  tenantId: string
): Promise<
  | { ok: true; data: { zone: WarehouseZone; stock: StockWithProduct[] } }
  | { ok: false; code: WarehouseErrorCode; message: string }
> {
  const main = await ensureMainWarehouse(tenantId);
  if (!main.ok) return main;
  const stock = await warehouseStockRepo.listByZoneId(main.data.id);
  return { ok: true, data: { zone: main.data, stock } };
}

export type CreateZonePayload = {
  locationId: string;
  name: string;
  activeForOrders?: boolean;
  sortOrder?: number;
};

export async function createZone(
  tenantId: string,
  payload: CreateZonePayload
): Promise<
  | { ok: true; data: WarehouseZone }
  | { ok: false; code: WarehouseErrorCode; message: string }
> {
  if (typeof payload.locationId !== "string" || payload.locationId.length === 0) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.BAD_REQUEST, message: "locationId è obbligatorio" };
  }
  const nameV = validateZoneName(payload.name);
  if (!nameV.ok) return { ok: false, code: WAREHOUSE_ERROR_CODES.BAD_REQUEST, message: nameV.message };

  // Verifica che la location esista e appartenga al tenant (locationsRepo non ha helper scope-tenant).
  const loc = await locationsRepo.getById(payload.locationId);
  if (!loc || loc.tenantId !== tenantId) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.LOCATION_NOT_FOUND,
      message: "Sede non trovata o non appartiene a questo club",
    };
  }

  // Duplicate check (escluso magazzino centrale)
  const dup = await warehouseZonesRepo.findByNameInLocation(tenantId, payload.locationId, nameV.value);
  if (dup) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.DUPLICATE_ZONE_NAME,
      message: "Una zona con questo nome esiste già in questa sede",
    };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await warehouseZonesRepo.insertZone({
    id,
    tenantId,
    locationId: payload.locationId,
    name: nameV.value,
    activeForOrders: payload.activeForOrders ?? true,
    isMainWarehouse: false,
    sortOrder: payload.sortOrder ?? 0,
    createdAt: now,
    updatedAt: now,
  });

  const created = await warehouseZonesRepo.getByIdAndTenant(id, tenantId);
  if (!created) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non recuperabile" };
  }
  return { ok: true, data: created };
}

export type UpdateZonePayload = Partial<Pick<CreateZonePayload, "name" | "activeForOrders" | "sortOrder">>;

export async function updateZone(
  tenantId: string,
  zoneId: string,
  payload: UpdateZonePayload
): Promise<
  | { ok: true; data: WarehouseZone }
  | { ok: false; code: WarehouseErrorCode; message: string }
> {
  const existing = await warehouseZonesRepo.getByIdAndTenant(zoneId, tenantId);
  if (!existing) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
  }
  if (existing.isMainWarehouse) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.CANNOT_MODIFY_MAIN_WAREHOUSE,
      message: "Il magazzino centrale non è modificabile",
    };
  }

  const patch: warehouseZonesRepo.WarehouseZonePatch = {};
  if (payload.name !== undefined) {
    const nameV = validateZoneName(payload.name);
    if (!nameV.ok) return { ok: false, code: WAREHOUSE_ERROR_CODES.BAD_REQUEST, message: nameV.message };
    if (nameV.value !== existing.name) {
      const dup = await warehouseZonesRepo.findByNameInLocation(
        tenantId,
        existing.locationId,
        nameV.value,
        zoneId
      );
      if (dup) {
        return {
          ok: false,
          code: WAREHOUSE_ERROR_CODES.DUPLICATE_ZONE_NAME,
          message: "Una zona con questo nome esiste già in questa sede",
        };
      }
    }
    patch.name = nameV.value;
  }
  if (payload.activeForOrders !== undefined) {
    if (typeof payload.activeForOrders !== "boolean") {
      return {
        ok: false,
        code: WAREHOUSE_ERROR_CODES.BAD_REQUEST,
        message: "activeForOrders deve essere booleano",
      };
    }
    patch.activeForOrders = payload.activeForOrders;
  }
  if (payload.sortOrder !== undefined) {
    if (typeof payload.sortOrder !== "number" || !Number.isInteger(payload.sortOrder)) {
      return {
        ok: false,
        code: WAREHOUSE_ERROR_CODES.BAD_REQUEST,
        message: "L'ordine deve essere un numero intero",
      };
    }
    patch.sortOrder = payload.sortOrder;
  }

  const now = new Date().toISOString();
  await warehouseZonesRepo.updateZone(zoneId, tenantId, patch, now);

  const updated = await warehouseZonesRepo.getByIdAndTenant(zoneId, tenantId);
  if (!updated) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non recuperabile dopo update" };
  }
  return { ok: true, data: updated };
}

/**
 * Trasferisce N unità di un prodotto dal magazzino centrale a una zona fisica.
 * Atomico in transazione. Fallisce con INSUFFICIENT_STOCK se il centrale ha meno
 * disponibile (quantity - qty_reserved) di N.
 */
export async function transferFromMainWarehouse(
  tenantId: string,
  toZoneId: string,
  productId: string,
  quantity: number,
  actorUserId: string
): Promise<
  | { ok: true; data: { transferred: number; zoneId: string; productId: string } }
  | { ok: false; code: WarehouseErrorCode; message: string; available?: number }
> {
  const qV = validateQuantity(quantity, "La quantità");
  if (!qV.ok) return { ok: false, code: WAREHOUSE_ERROR_CODES.BAD_REQUEST, message: qV.message };

  const toZone = await warehouseZonesRepo.getByIdAndTenant(toZoneId, tenantId);
  if (!toZone) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona destinazione non trovata" };
  }
  if (toZone.isMainWarehouse) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.BAD_REQUEST,
      message: "Non puoi smistare verso il magazzino centrale stesso",
    };
  }

  const product = await productsRepo.getByIdAndTenant(productId, tenantId);
  if (!product) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.PRODUCT_NOT_FOUND, message: "Prodotto non trovato" };
  }

  const main = await ensureMainWarehouse(tenantId);
  if (!main.ok) return main;

  const now = new Date().toISOString();
  const result = await warehouseStockRepo.transferStock({
    tenantId,
    fromZoneId: main.data.id,
    toZoneId,
    productId,
    quantity: qV.value,
    updatedAt: now,
    extraInTx: () => {
      stockMovementsRepo.insertSync({
        tenantId,
        type: "TRANSFER",
        productId,
        fromZoneId: main.data.id,
        toZoneId,
        quantity: qV.value,
        reason: null,
        note: null,
        sourceType: null,
        sourceId: null,
        actorUserId,
        createdAt: now,
      });
    },
  });

  if (!result.ok) {
    if (result.code === "ORIGIN_NOT_FOUND") {
      return {
        ok: false,
        code: WAREHOUSE_ERROR_CODES.INSUFFICIENT_STOCK,
        message: "Il prodotto non è in stock nel magazzino centrale",
        available: 0,
      };
    }
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.INSUFFICIENT_STOCK,
      message: result.message,
      available: result.available,
    };
  }

  return { ok: true, data: { transferred: qV.value, zoneId: toZoneId, productId } };
}

/**
 * Elimina una zona fisica. Vietato sul magazzino centrale. Vietato se la zona contiene
 * ANCORA prodotti (almeno una riga in `warehouse_stock` per quella zona): il proprietario
 * deve prima consumare lo stock o non averlo mai smistato.
 */
export async function deleteZone(
  tenantId: string,
  zoneId: string
): Promise<
  | { ok: true }
  | { ok: false; code: WarehouseErrorCode; message: string; productCount?: number }
> {
  const zone = await warehouseZonesRepo.getByIdAndTenant(zoneId, tenantId);
  if (!zone) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
  }
  if (zone.isMainWarehouse) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.CANNOT_MODIFY_MAIN_WAREHOUSE,
      message: "Il magazzino centrale non si può eliminare",
    };
  }
  const productCount = await warehouseStockRepo.countByZoneId(zoneId);
  if (productCount > 0) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.ZONE_NOT_EMPTY,
      message: `Impossibile eliminare la zona: contiene ${productCount} prodott${productCount === 1 ? "o" : "i"}. Consuma o sposta tutto lo stock prima di eliminarla.`,
      productCount,
    };
  }
  await warehouseZonesRepo.deleteZone(zoneId, tenantId);
  return { ok: true };
}

/**
 * Trasferimento GENERICO tra due zone qualsiasi (Step 15-sexies + Step 17).
 * Atomico; logga TRANSFER in stock_movements via extraInTx.
 */
export async function transferBetweenZones(
  tenantId: string,
  fromZoneId: string,
  toZoneId: string,
  productId: string,
  quantity: number,
  actorUserId: string
): Promise<
  | { ok: true; data: { transferred: number; fromZoneId: string; toZoneId: string; productId: string } }
  | { ok: false; code: WarehouseErrorCode; message: string; available?: number }
> {
  const qV = validateQuantity(quantity, "La quantità");
  if (!qV.ok) return { ok: false, code: WAREHOUSE_ERROR_CODES.BAD_REQUEST, message: qV.message };

  if (typeof fromZoneId !== "string" || fromZoneId.length === 0) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.BAD_REQUEST, message: "fromZoneId è obbligatorio" };
  }
  if (typeof toZoneId !== "string" || toZoneId.length === 0) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.BAD_REQUEST, message: "toZoneId è obbligatorio" };
  }
  if (typeof productId !== "string" || productId.length === 0) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.BAD_REQUEST, message: "productId è obbligatorio" };
  }

  if (fromZoneId === toZoneId) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.SAME_ZONE,
      message: "Zona di origine e destinazione non possono coincidere",
    };
  }

  const [fromZone, toZone] = await Promise.all([
    warehouseZonesRepo.getByIdAndTenant(fromZoneId, tenantId),
    warehouseZonesRepo.getByIdAndTenant(toZoneId, tenantId),
  ]);
  if (!fromZone) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona di origine non trovata" };
  }
  if (!toZone) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona di destinazione non trovata" };
  }
  if (fromZone.locationId !== toZone.locationId) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.LOCATION_MISMATCH,
      message: "Le zone devono appartenere alla stessa sede",
    };
  }

  const product = await productsRepo.getByIdAndTenant(productId, tenantId);
  if (!product) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.PRODUCT_NOT_FOUND, message: "Prodotto non trovato" };
  }
  if (!product.active) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.PRODUCT_ARCHIVED,
      message: "Il prodotto è archiviato: ripristinalo prima di trasferirlo",
    };
  }

  const now = new Date().toISOString();
  const result = await warehouseStockRepo.transferStock({
    tenantId,
    fromZoneId,
    toZoneId,
    productId,
    quantity: qV.value,
    updatedAt: now,
    extraInTx: () => {
      stockMovementsRepo.insertSync({
        tenantId,
        type: "TRANSFER",
        productId,
        fromZoneId,
        toZoneId,
        quantity: qV.value,
        reason: null,
        note: null,
        sourceType: null,
        sourceId: null,
        actorUserId,
        createdAt: now,
      });
    },
  });

  if (!result.ok) {
    if (result.code === "ORIGIN_NOT_FOUND") {
      return {
        ok: false,
        code: WAREHOUSE_ERROR_CODES.INSUFFICIENT_STOCK,
        message: "Il prodotto non è presente nella zona di origine",
        available: 0,
      };
    }
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.INSUFFICIENT_STOCK,
      message: result.message,
      available: result.available,
    };
  }

  return {
    ok: true,
    data: { transferred: qV.value, fromZoneId, toZoneId, productId },
  };
}

/**
 * Imposta la soglia di scorta minima per (zona, prodotto). Step 18.
 * null = rimuove la soglia (disattiva alert per quella riga).
 */
export async function setLowThreshold(
  tenantId: string,
  zoneId: string,
  productId: string,
  lowThreshold: number | null
): Promise<
  | { ok: true }
  | { ok: false; code: WarehouseErrorCode; message: string }
> {
  if (lowThreshold !== null) {
    if (
      typeof lowThreshold !== "number" ||
      !Number.isInteger(lowThreshold) ||
      lowThreshold < 0 ||
      lowThreshold > 1_000_000
    ) {
      return {
        ok: false,
        code: WAREHOUSE_ERROR_CODES.BAD_REQUEST,
        message:
          "La soglia deve essere un intero tra 0 e 1.000.000 (oppure null per disattivare l'alert)",
      };
    }
  }

  const zone = await warehouseZonesRepo.getByIdAndTenant(zoneId, tenantId);
  if (!zone) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
  }
  const stockRow = await warehouseStockRepo.getByZoneAndProduct(zoneId, productId);
  if (!stockRow) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.PRODUCT_NOT_FOUND,
      message:
        "Il prodotto non è ancora presente in questa zona — smista prima dal magazzino centrale",
    };
  }
  const now = new Date().toISOString();
  await warehouseStockRepo.updateLowThreshold(zoneId, productId, lowThreshold, now);
  return { ok: true };
}

/** Lista alert (stock sotto soglia) del tenant, ordinati per gravità decrescente. Step 18. */
export async function listAlerts(tenantId: string) {
  return warehouseStockRepo.listAlerts(tenantId);
}

/** Conteggio rapido alert (per badge contatore). Step 18. */
export async function countAlerts(tenantId: string): Promise<number> {
  return warehouseStockRepo.countAlerts(tenantId);
}

/**
 * Imposta il default_quantity per una coppia (zona, prodotto). La riga stock
 * deve già esistere (lo stock si crea via transferFromMainWarehouse o carico bolla).
 */
export async function setDefaultQuantity(
  tenantId: string,
  zoneId: string,
  productId: string,
  defaultQuantity: number | null
): Promise<
  | { ok: true }
  | { ok: false; code: WarehouseErrorCode; message: string }
> {
  if (defaultQuantity !== null) {
    if (typeof defaultQuantity !== "number" || !Number.isInteger(defaultQuantity) || defaultQuantity < 0) {
      return {
        ok: false,
        code: WAREHOUSE_ERROR_CODES.BAD_REQUEST,
        message: "default_quantity deve essere un intero ≥ 0 (o null per rimuoverlo)",
      };
    }
  }

  const zone = await warehouseZonesRepo.getByIdAndTenant(zoneId, tenantId);
  if (!zone) {
    return { ok: false, code: WAREHOUSE_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
  }
  const stockRow = await warehouseStockRepo.getByZoneAndProduct(zoneId, productId);
  if (!stockRow) {
    return {
      ok: false,
      code: WAREHOUSE_ERROR_CODES.PRODUCT_NOT_FOUND,
      message: "Il prodotto non è ancora presente in questa zona — smista prima dal magazzino centrale",
    };
  }
  const now = new Date().toISOString();
  await warehouseStockRepo.updateDefaultQuantity(zoneId, productId, defaultQuantity, now);
  return { ok: true };
}
