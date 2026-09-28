import "server-only";
import { randomUUID } from "crypto";
import { db, sqliteDb } from "@/db";
import { auditLog } from "@/db/schema";
import * as eventOrdersRepo from "@/repos/event-orders.repo";
import * as eventOrderItemsRepo from "@/repos/event-order-items.repo";
import * as eventsRepo from "@/repos/events.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as productsRepo from "@/repos/products.repo";
import * as menusRepo from "@/repos/menus.repo";
import * as menuItemsRepo from "@/repos/menu-items.repo";
import * as warehouseZonesRepo from "@/repos/warehouse-zones.repo";
import * as stockMovementsRepo from "@/repos/stock-movements.repo";
import type { EventOrderSourceUi } from "@/lib/orders/order-source";
import { ORDER_REQUIRES_OPEN_SERATA_MESSAGE } from "@/lib/orders/order-draft-domain";
import { LIVE_CONTEXT_CODES } from "@/lib/live-context-codes";
import { createNotification } from "@/services/notifications.service";
import { sumPaxPricesFromReservationJson, eurToCents } from "@/lib/pax-prices-total";

// --- Error codes (Fase 1: editing righe BOZZA + scelta zona) ---

export const EVENT_ORDER_ERROR_CODES = {
  BAD_REQUEST: "BAD_REQUEST",
  ORDER_NOT_FOUND: "ORDER_NOT_FOUND",
  ORDER_NOT_BOZZA: "ORDER_NOT_BOZZA",
  ORDER_NOT_IN_STATE: "ORDER_NOT_IN_STATE",
  ITEM_NOT_FOUND: "ITEM_NOT_FOUND",
  VERSION_CONFLICT: "VERSION_CONFLICT",
  PRODUCT_NOT_FOUND: "PRODUCT_NOT_FOUND",
  PRODUCT_ARCHIVED: "PRODUCT_ARCHIVED",
  NO_ACTIVE_MENU: "NO_ACTIVE_MENU",
  MENU_ITEM_NOT_FOUND: "MENU_ITEM_NOT_FOUND",
  ZONE_NOT_FOUND: "ZONE_NOT_FOUND",
  ZONE_DISABLED: "ZONE_DISABLED",
  ZONE_TENANT_MISMATCH: "ZONE_TENANT_MISMATCH",
  ZONE_NOT_SET: "ZONE_NOT_SET",
  TENANT_MISMATCH: "TENANT_MISMATCH",
  EMPTY_ORDER: "EMPTY_ORDER",
  STOCK_INSUFFICIENT: "STOCK_INSUFFICIENT",
  CANCEL_REASON_REQUIRED: "CANCEL_REASON_REQUIRED",
  EVENT_NOT_OPEN: "EVENT_NOT_OPEN",
  /** Tetto morbido: totale ordine oltre il budget del tavolo, serve conferma esplicita per inviare. */
  OVER_BUDGET: "OVER_BUDGET",
} as const;

export type EventOrderErrorCode =
  (typeof EVENT_ORDER_ERROR_CODES)[keyof typeof EVENT_ORDER_ERROR_CODES];

export function getHttpStatusForEventOrderErrorCode(code: EventOrderErrorCode): number {
  switch (code) {
    case EVENT_ORDER_ERROR_CODES.BAD_REQUEST:
    case EVENT_ORDER_ERROR_CODES.EMPTY_ORDER:
    case EVENT_ORDER_ERROR_CODES.ZONE_NOT_SET:
    case EVENT_ORDER_ERROR_CODES.CANCEL_REASON_REQUIRED:
      return 400;
    case EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND:
    case EVENT_ORDER_ERROR_CODES.ITEM_NOT_FOUND:
    case EVENT_ORDER_ERROR_CODES.PRODUCT_NOT_FOUND:
    case EVENT_ORDER_ERROR_CODES.ZONE_NOT_FOUND:
      return 404;
    case EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH:
    case EVENT_ORDER_ERROR_CODES.ZONE_TENANT_MISMATCH:
      return 403;
    case EVENT_ORDER_ERROR_CODES.ORDER_NOT_BOZZA:
    case EVENT_ORDER_ERROR_CODES.ORDER_NOT_IN_STATE:
    case EVENT_ORDER_ERROR_CODES.PRODUCT_ARCHIVED:
    case EVENT_ORDER_ERROR_CODES.NO_ACTIVE_MENU:
    case EVENT_ORDER_ERROR_CODES.MENU_ITEM_NOT_FOUND:
    case EVENT_ORDER_ERROR_CODES.ZONE_DISABLED:
    case EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT:
    case EVENT_ORDER_ERROR_CODES.STOCK_INSUFFICIENT:
    case EVENT_ORDER_ERROR_CODES.EVENT_NOT_OPEN:
    case EVENT_ORDER_ERROR_CODES.OVER_BUDGET:
      return 409;
    default:
      return 500;
  }
}

type ServiceFailure = {
  ok: false;
  code: EventOrderErrorCode;
  message: string;
  details?: unknown;
};

/**
 * INSERT su audit_log (sync, dentro transazione). Copiato VERBATIM da
 * event.service.ts: atomico con la transazione (se fallisce, rollback).
 */
function insertAuditSync(row: {
  tenantId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  meta: Record<string, unknown>;
  createdAt: string;
}): void {
  sqliteDb
    .prepare(
      `INSERT INTO audit_log (id, tenant_id, actor_user_id, action, entity_type, entity_id, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      randomUUID(),
      row.tenantId,
      row.actorUserId,
      row.action,
      row.entityType,
      row.entityId,
      JSON.stringify(row.meta),
      row.createdAt
    );
}

/**
 * INSERT su audit_log async best-effort (fuori transazione). Non blocca mai il
 * flusso chiamante: errori vengono solo loggati. Shape copiata da recordAuthEvent.
 */
async function recordOrderAuditAsync(args: {
  tenantId: string;
  actorUserId: string;
  action: string;
  entityId: string;
  meta: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLog).values({
      id: randomUUID(),
      tenantId: args.tenantId,
      actorUserId: args.actorUserId,
      action: args.action,
      entityType: "event_order",
      entityId: args.entityId,
      metaJson: JSON.stringify(args.meta),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn(`[auditLog] ${args.action} failed (best-effort)`, err);
  }
}

export async function createOrGetDraftOrder(input: {
  tenantId: string;
  userId: string;
  eventId: string;
  reservationId: string;
  sourceUi: EventOrderSourceUi;
}): Promise<
  | { ok: true; orderId: string; reused: boolean }
  | { ok: false; code: string; message: string }
> {
  const res = await tableReservationsRepo.getByIdAndTenantId(input.reservationId, input.tenantId);
  if (!res) {
    return { ok: false, code: "RESERVATION_NOT_FOUND", message: "Prenotazione non trovata" };
  }
  if (res.eventId !== input.eventId) {
    return { ok: false, code: "EVENT_MISMATCH", message: "Prenotazione non appartiene a questa serata" };
  }

  const eventRow = await eventsRepo.getById(input.eventId);
  if (!eventRow || eventRow.tenantId !== input.tenantId) {
    return { ok: false, code: LIVE_CONTEXT_CODES.EVENT_NOT_FOUND, message: "Serata non trovata" };
  }
  if (eventRow.status !== "open") {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_NOT_OPEN,
      message: ORDER_REQUIRES_OPEN_SERATA_MESSAGE,
    };
  }

  const existing = await eventOrdersRepo.findBozzaByReservationId(input.reservationId);
  if (existing) {
    return { ok: true, orderId: existing.id, reused: true };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await eventOrdersRepo.insertEventOrder({
    id,
    tenantId: input.tenantId,
    eventId: input.eventId,
    reservationId: input.reservationId,
    createdByUserId: input.userId,
    sourceUi: input.sourceUi,
    createdAt: now,
    updatedAt: now,
  });
  await recordOrderAuditAsync({
    tenantId: input.tenantId,
    actorUserId: input.userId,
    action: "event_order.created",
    entityId: id,
    meta: {
      eventId: input.eventId,
      reservationId: input.reservationId,
      sourceUi: input.sourceUi,
      orderType: "TABLE",
    },
  });
  return { ok: true, orderId: id, reused: false };
}

export async function listOrdersForEvent(
  tenantId: string,
  eventId: string,
  opts: { reservationId?: string } = {}
) {
  return eventOrdersRepo.listByTenantAndEventId(tenantId, eventId, opts);
}

/** Conta ordini per ogni prenotazione di un evento. Map<reservationId, count>. */
export async function countOrdersByReservation(
  tenantId: string,
  eventId: string
): Promise<Map<string, number>> {
  return eventOrdersRepo.countByEventGroupedByReservation(tenantId, eventId);
}

/**
 * Somma i totali (centesimi) degli ordini committati (INVIATO/LETTO/TERMINATO) per ogni
 * prenotazione di un evento. Map<reservationId, totalCents>. Esclude BOZZA e ANNULLATO.
 */
export async function sumOrdersTotalByReservation(
  tenantId: string,
  eventId: string
): Promise<Map<string, number>> {
  return eventOrdersRepo.sumCommittedTotalsByEventGroupedByReservation(tenantId, eventId);
}

/**
 * Crea una nuova bozza ordine WALKIN (volatile, senza reservation). Niente
 * idempotenza: ogni chiamata crea una nuova bozza. Pulizia delle bozze
 * walk-in non inviate avviene a chiusura serata (decisione 2026-05-17).
 *
 * Pre: serata aperta. Niente check reservation (per definizione non c'è).
 */
export async function createWalkinDraftOrder(input: {
  tenantId: string;
  userId: string;
  eventId: string;
  sourceUi: EventOrderSourceUi;
}): Promise<
  | { ok: true; orderId: string }
  | { ok: false; code: string; message: string }
> {
  const eventRow = await eventsRepo.getById(input.eventId);
  if (!eventRow || eventRow.tenantId !== input.tenantId) {
    return { ok: false, code: LIVE_CONTEXT_CODES.EVENT_NOT_FOUND, message: "Serata non trovata" };
  }
  if (eventRow.status !== "open") {
    return {
      ok: false,
      code: LIVE_CONTEXT_CODES.EVENT_NOT_OPEN,
      message: ORDER_REQUIRES_OPEN_SERATA_MESSAGE,
    };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await eventOrdersRepo.insertEventOrder({
    id,
    tenantId: input.tenantId,
    eventId: input.eventId,
    reservationId: null,
    orderType: "WALKIN",
    createdByUserId: input.userId,
    sourceUi: input.sourceUi,
    createdAt: now,
    updatedAt: now,
  });
  await recordOrderAuditAsync({
    tenantId: input.tenantId,
    actorUserId: input.userId,
    action: "event_order.created",
    entityId: id,
    meta: {
      eventId: input.eventId,
      sourceUi: input.sourceUi,
      orderType: "WALKIN",
    },
  });
  return { ok: true, orderId: id };
}

// --- Fase 1: editing righe BOZZA + scelta zona ---

/**
 * Imposta o cambia la zona di magazzino da cui l'ordine eroga. Solo in BOZZA.
 * Optimistic concurrency: client passa `expectedVersion`.
 *
 * Vincoli:
 *   - ordine deve essere in BOZZA (post-INVIATO la zona è immutabile)
 *   - zona deve appartenere al tenant
 *   - zona deve avere `active_for_orders=1`
 *   - zona NON deve essere il magazzino centrale (i camerieri non vendono dal centrale)
 */
export async function setOrderZone(input: {
  tenantId: string;
  orderId: string;
  zoneId: string;
  expectedVersion: number;
}): Promise<{ ok: true; newVersion: number } | ServiceFailure> {
  const order = await eventOrdersRepo.getById(input.orderId);
  if (!order) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND,
      message: "Ordine non trovato",
    };
  }
  if (order.tenantId !== input.tenantId) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH,
      message: "Ordine non appartiene a questo club",
    };
  }
  if (order.status !== "BOZZA") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_BOZZA,
      message: "La zona può essere cambiata solo in stato BOZZA",
    };
  }
  // Spec §10: ordini di serata chiusa sono read-only. Le bozze TABLE
  // sopravvivono alla chiusura, quindi BOZZA da sola non basta come guard.
  const eventCheck = await ensureEventIsOpen(input.tenantId, order.eventId);
  if (!eventCheck.ok) return eventCheck;

  const zone = await warehouseZonesRepo.getByIdAndTenant(input.zoneId, input.tenantId);
  if (!zone) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ZONE_NOT_FOUND,
      message: "Zona di magazzino non trovata",
    };
  }
  if (zone.isMainWarehouse) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ZONE_DISABLED,
      message: "Non puoi vendere direttamente dal magazzino centrale",
    };
  }
  if (!zone.activeForOrders) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ZONE_DISABLED,
      message: "Zona non abilitata alla vendita",
    };
  }

  const now = new Date().toISOString();
  const ok = eventOrdersRepo.updateZoneIdSync({
    id: input.orderId,
    zoneId: input.zoneId,
    expectedVersion: input.expectedVersion,
    updatedAt: now,
  });
  if (!ok) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT,
      message: "Versione obsoleta — ricarica la pagina",
    };
  }
  return { ok: true, newVersion: input.expectedVersion + 1 };
}

/**
 * Aggiunge una riga all'ordine BOZZA. Snapshot di name + unit_price_cents
 * congelati ALL'AGGIUNTA (decisione 2026-05-17). Ricalcola total_cents e
 * incrementa version in transazione atomica.
 */
export async function addOrderItem(input: {
  tenantId: string;
  orderId: string;
  productId: string;
  quantity: number;
  notes: string | null;
  expectedVersion: number;
}): Promise<{ ok: true; itemId: string; newVersion: number; totalCents: number } | ServiceFailure> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.BAD_REQUEST,
      message: "Quantità deve essere intero ≥ 1",
    };
  }

  const order = await eventOrdersRepo.getById(input.orderId);
  if (!order) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Ordine non trovato" };
  }
  if (order.tenantId !== input.tenantId) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH, message: "Ordine non appartiene a questo club" };
  }
  if (order.status !== "BOZZA") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_BOZZA,
      message: "Le righe possono essere aggiunte solo in stato BOZZA",
    };
  }
  // Spec §10: niente mutazioni su ordini di serata chiusa (bozze TABLE residue).
  const eventCheck = await ensureEventIsOpen(input.tenantId, order.eventId);
  if (!eventCheck.ok) return eventCheck;

  const product = await productsRepo.getByIdAndTenant(input.productId, input.tenantId);
  if (!product) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.PRODUCT_NOT_FOUND,
      message: "Prodotto non trovato",
    };
  }
  if (!product.active) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.PRODUCT_ARCHIVED,
      message: "Prodotto archiviato — non può essere aggiunto a nuovi ordini",
    };
  }

  // M3 (2026-06-13): lo snapshot prezzo è SEMPRE quello della voce del menù attivo
  // (menu_items.price_cents), non più products.default_price_cents (schema §menuItems:
  // "default_price_cents non è più fallback"). Policy fuori-menù = errore hard, coerente
  // con il filtro UI del composer e con NO_ACTIVE_MENU della rotta warehouse-stock:
  // un prodotto non presente/visibile nel menù attivo NON è ordinabile.
  const activeMenu = await menusRepo.getActiveByTenantId(input.tenantId);
  if (!activeMenu) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.NO_ACTIVE_MENU,
      message: "Nessun menù attivo per questo club — attiva un menù prima di ordinare",
    };
  }
  const menuItem = await menuItemsRepo.getByMenuAndProduct(activeMenu.id, input.productId);
  if (!menuItem || !menuItem.isVisible) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.MENU_ITEM_NOT_FOUND,
      message: "Prodotto non presente nel menù attivo — non può essere ordinato",
    };
  }

  // Transazione SYNC: INSERT item + ricalcolo total + UPDATE order(version, total_cents).
  // Pattern obbligato da better-sqlite3 (memoria: niente Drizzle async in transazione).
  const itemId = crypto.randomUUID();
  const now = new Date().toISOString();
  let newTotalCents = 0;
  let optimisticOk = false;

  const runTx = sqliteDb.transaction(() => {
    eventOrderItemsRepo.insertItemSync({
      id: itemId,
      orderId: input.orderId,
      productId: input.productId,
      nameSnapshot: product.name,
      unitPriceCentsSnapshot: menuItem.priceCents,
      quantity: input.quantity,
      notes: input.notes,
      createdAt: now,
    });

    newTotalCents = eventOrderItemsRepo.computeTotalCentsByOrderIdSync(input.orderId);

    optimisticOk = eventOrdersRepo.updateTotalAndBumpVersionSync({
      id: input.orderId,
      totalCents: newTotalCents,
      expectedVersion: input.expectedVersion,
      updatedAt: now,
    });

    if (!optimisticOk) {
      // Forza rollback dell'INSERT item lanciando.
      throw new VersionConflictError();
    }
  });

  try {
    runTx();
  } catch (e) {
    if (e instanceof VersionConflictError) {
      return {
        ok: false,
        code: EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT,
        message: "Versione obsoleta — ricarica la pagina",
      };
    }
    throw e;
  }

  return { ok: true, itemId, newVersion: input.expectedVersion + 1, totalCents: newTotalCents };
}

/**
 * Modifica quantity/notes di una riga BOZZA. NON modifica name_snapshot né
 * unit_price_cents_snapshot (sono congelati all'INSERT). Ricalcola total_cents
 * e incrementa version in transazione.
 */
export async function updateOrderItem(input: {
  tenantId: string;
  itemId: string;
  quantity?: number;
  notes?: string | null;
  expectedVersion: number;
}): Promise<{ ok: true; newVersion: number; totalCents: number } | ServiceFailure> {
  if (input.quantity !== undefined && (!Number.isInteger(input.quantity) || input.quantity < 1)) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.BAD_REQUEST,
      message: "Quantità deve essere intero ≥ 1",
    };
  }

  const item = await eventOrderItemsRepo.getById(input.itemId);
  if (!item) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.ITEM_NOT_FOUND, message: "Riga non trovata" };
  }

  const order = await eventOrdersRepo.getById(item.orderId);
  if (!order) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Ordine non trovato" };
  }
  if (order.tenantId !== input.tenantId) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH, message: "Ordine non appartiene a questo club" };
  }
  if (order.status !== "BOZZA") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_BOZZA,
      message: "Le righe possono essere modificate solo in stato BOZZA",
    };
  }
  // Spec §10: niente mutazioni su ordini di serata chiusa (bozze TABLE residue).
  const eventCheckUpd = await ensureEventIsOpen(input.tenantId, order.eventId);
  if (!eventCheckUpd.ok) return eventCheckUpd;

  const now = new Date().toISOString();
  let newTotalCents = 0;
  let optimisticOk = false;

  const runTx = sqliteDb.transaction(() => {
    eventOrderItemsRepo.updateItemSync(input.itemId, {
      quantity: input.quantity,
      notes: input.notes,
    });
    newTotalCents = eventOrderItemsRepo.computeTotalCentsByOrderIdSync(item.orderId);
    optimisticOk = eventOrdersRepo.updateTotalAndBumpVersionSync({
      id: item.orderId,
      totalCents: newTotalCents,
      expectedVersion: input.expectedVersion,
      updatedAt: now,
    });
    if (!optimisticOk) throw new VersionConflictError();
  });

  try {
    runTx();
  } catch (e) {
    if (e instanceof VersionConflictError) {
      return {
        ok: false,
        code: EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT,
        message: "Versione obsoleta — ricarica la pagina",
      };
    }
    throw e;
  }

  return { ok: true, newVersion: input.expectedVersion + 1, totalCents: newTotalCents };
}

/**
 * Elimina una riga BOZZA. Ricalcola total_cents e incrementa version
 * in transazione.
 */
export async function removeOrderItem(input: {
  tenantId: string;
  itemId: string;
  expectedVersion: number;
}): Promise<{ ok: true; newVersion: number; totalCents: number } | ServiceFailure> {
  const item = await eventOrderItemsRepo.getById(input.itemId);
  if (!item) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.ITEM_NOT_FOUND, message: "Riga non trovata" };
  }

  const order = await eventOrdersRepo.getById(item.orderId);
  if (!order) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Ordine non trovato" };
  }
  if (order.tenantId !== input.tenantId) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH, message: "Ordine non appartiene a questo club" };
  }
  if (order.status !== "BOZZA") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_BOZZA,
      message: "Le righe possono essere rimosse solo in stato BOZZA",
    };
  }
  // Spec §10: niente mutazioni su ordini di serata chiusa (bozze TABLE residue).
  const eventCheckDel = await ensureEventIsOpen(input.tenantId, order.eventId);
  if (!eventCheckDel.ok) return eventCheckDel;

  const now = new Date().toISOString();
  let newTotalCents = 0;
  let optimisticOk = false;

  const runTx = sqliteDb.transaction(() => {
    eventOrderItemsRepo.deleteItemSync(input.itemId);
    newTotalCents = eventOrderItemsRepo.computeTotalCentsByOrderIdSync(item.orderId);
    optimisticOk = eventOrdersRepo.updateTotalAndBumpVersionSync({
      id: item.orderId,
      totalCents: newTotalCents,
      expectedVersion: input.expectedVersion,
      updatedAt: now,
    });
    if (!optimisticOk) throw new VersionConflictError();
  });

  try {
    runTx();
  } catch (e) {
    if (e instanceof VersionConflictError) {
      return {
        ok: false,
        code: EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT,
        message: "Versione obsoleta — ricarica la pagina",
      };
    }
    throw e;
  }

  return { ok: true, newVersion: input.expectedVersion + 1, totalCents: newTotalCents };
}

/**
 * Dettaglio ordine + righe ordinate per createdAt. Read-only, usato dalla UI
 * di dettaglio ordine in "Ordini serata".
 */
export async function getOrderWithItems(tenantId: string, orderId: string) {
  const order = await eventOrdersRepo.getById(orderId);
  if (!order || order.tenantId !== tenantId) {
    return null;
  }
  const items = await eventOrderItemsRepo.listByOrderId(orderId);
  // budgetCents: tetto morbido del tavolo (somma prezzi paganti), o null se non applicabile.
  // Il composer lo usa per mostrare budget/residuo live mentre si compongono le righe.
  const budgetCents = await getOrderTableBudgetCents(tenantId, order);
  return { order, items, budgetCents };
}

/** Sentinel error per forzare rollback transazione su version conflict. */
class VersionConflictError extends Error {
  constructor() {
    super("Optimistic concurrency conflict");
    this.name = "VersionConflictError";
  }
}

/** Dettaglio per riga che ha causato STOCK_INSUFFICIENT. */
export type StockInsufficientLine = {
  productId: string;
  productName: string;
  requested: number;
  available: number;
};

/** Sentinel error per stock insufficiente: include la riga colpevole per UI. */
class StockInsufficientError extends Error {
  constructor(public detail: StockInsufficientLine) {
    super("Stock insufficiente");
    this.name = "StockInsufficientError";
  }
}

// --- Fase 2: transizioni stato con scalo stock atomico (decisione K, spec 2026-05-17) ---

/**
 * Check serata aperta. Mutazioni di stato richiedono `event.status === 'open'`.
 * cancelOrder fa un check soft: vedi commenti dove chiamato.
 */
async function ensureEventIsOpen(
  tenantId: string,
  eventId: string
): Promise<{ ok: true } | ServiceFailure> {
  const eventRow = await eventsRepo.getById(eventId);
  if (!eventRow || eventRow.tenantId !== tenantId) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND,
      message: "Serata non trovata",
    };
  }
  if (eventRow.status !== "open") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.EVENT_NOT_OPEN,
      message: "La serata non è aperta",
    };
  }
  return { ok: true };
}

/**
 * Budget del tavolo in centesimi = somma dei prezzi paganti (`pax_prices_json`) della
 * prenotazione collegata. `null` se l'ordine non ha budget applicabile: WALKIN, nessuna
 * prenotazione, o prezzi paganti non impostati (tavolo senza budget → nessun controllo).
 */
export async function getOrderTableBudgetCents(
  tenantId: string,
  order: { orderType: string; reservationId: string | null }
): Promise<number | null> {
  if (order.orderType !== "TABLE" || !order.reservationId) return null;
  const reservation = await tableReservationsRepo.getByIdAndTenantId(order.reservationId, tenantId);
  if (!reservation) return null;
  const budgetEur = sumPaxPricesFromReservationJson(reservation.paxPricesJson, reservation.pax);
  if (budgetEur == null) return null;
  return eurToCents(budgetEur);
}

function formatEurFromCents(cents: number): string {
  return (cents / 100).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * BOZZA → INVIATO. Scala stock atomicamente: per ogni riga
 *   UPDATE warehouse_stock SET qty_reserved = qty_reserved + N
 *   WHERE zone_id=? AND product_id=? AND (quantity - qty_reserved) >= N
 * Se 0 righe matchano → STOCK_INSUFFICIENT con dettaglio prodotto + rollback completo
 * (blocco hard: anche una sola riga insufficiente impedisce tutto l'invio).
 *
 * Precondizioni: ordine in BOZZA, zona impostata, almeno una riga, serata aperta.
 */
export async function sendOrder(input: {
  tenantId: string;
  orderId: string;
  expectedVersion: number;
  actorUserId: string;
  /** Conferma esplicita di invio oltre budget (owner/manager). Senza, over-budget → OVER_BUDGET. */
  confirmOverBudget?: boolean;
}): Promise<
  | { ok: true; newVersion: number; eventId: string; overBudget: boolean; overBudgetCents: number }
  | (ServiceFailure & { stockDetail?: StockInsufficientLine })
> {
  const order = await eventOrdersRepo.getById(input.orderId);
  if (!order) return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Ordine non trovato" };
  if (order.tenantId !== input.tenantId) return { ok: false, code: EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH, message: "Ordine non appartiene a questo club" };
  if (order.status !== "BOZZA") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_BOZZA,
      message: "Solo gli ordini in BOZZA possono essere inviati",
    };
  }
  if (!order.zoneId) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ZONE_NOT_SET,
      message: "Seleziona una zona di magazzino prima di inviare",
    };
  }
  const eventCheck = await ensureEventIsOpen(input.tenantId, order.eventId);
  if (!eventCheck.ok) return eventCheck;

  const items = await eventOrderItemsRepo.listByOrderId(input.orderId);
  if (items.length === 0) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.EMPTY_ORDER,
      message: "Aggiungi almeno una riga prima di inviare",
    };
  }

  // Budget tavolo (tetto MORBIDO): se il totale ordine supera il budget (somma prezzi
  // paganti della prenotazione), l'invio richiede conferma esplicita. Con conferma
  // l'ordine parte comunque, marcato over-budget: la differenza va saldata in cassa.
  // Nessun budget (WALKIN / prezzi paganti non impostati) → nessun controllo.
  const budgetCents = await getOrderTableBudgetCents(input.tenantId, order);
  let overBudget = false;
  let overBudgetCents = 0;
  if (budgetCents != null && order.totalCents > budgetCents) {
    overBudget = true;
    overBudgetCents = order.totalCents - budgetCents;
    if (!input.confirmOverBudget) {
      return {
        ok: false,
        code: EVENT_ORDER_ERROR_CODES.OVER_BUDGET,
        message: `Ordine oltre il budget del tavolo: € ${formatEurFromCents(order.totalCents)} su budget € ${formatEurFromCents(
          budgetCents
        )} (differenza € ${formatEurFromCents(
          overBudgetCents
        )}). Conferma per inviare comunque; la differenza andrà saldata in cassa.`,
        details: { budgetCents, totalCents: order.totalCents, overBudgetCents },
      };
    }
  }

  const now = new Date().toISOString();
  const zoneId = order.zoneId;

  const runTx = sqliteDb.transaction(() => {
    for (const item of items) {
      // UPDATE atomico con check stock nel WHERE clause: se (quantity - qty_reserved) < N → 0 changes → blocco.
      const result = sqliteDb
        .prepare(
          `UPDATE warehouse_stock
             SET qty_reserved = qty_reserved + ?, updated_at = ?
           WHERE zone_id = ? AND product_id = ? AND (quantity - qty_reserved) >= ?`
        )
        .run(item.quantity, now, zoneId, item.productId, item.quantity);

      if (result.changes === 0) {
        // Distinguo "riga inesistente" da "stock insufficiente": leggo la riga.
        const row = sqliteDb
          .prepare(
            `SELECT quantity, qty_reserved FROM warehouse_stock WHERE zone_id = ? AND product_id = ?`
          )
          .get(zoneId, item.productId) as
          | { quantity: number; qty_reserved: number }
          | undefined;
        const available = row ? row.quantity - row.qty_reserved : 0;
        throw new StockInsufficientError({
          productId: item.productId,
          productName: item.nameSnapshot,
          requested: item.quantity,
          available,
        });
      }
    }

    const ok = eventOrdersRepo.updateStatusSync({
      id: input.orderId,
      newStatus: "INVIATO",
      expectedVersion: input.expectedVersion,
      actorUserId: input.actorUserId,
      updatedAt: now,
    });
    if (!ok) throw new VersionConflictError();

    // Marca over-budget (default a DB: 0 / false), snapshot della differenza all'invio.
    if (overBudget) {
      sqliteDb
        .prepare(`UPDATE event_orders SET over_budget = 1, over_budget_cents = ? WHERE id = ?`)
        .run(overBudgetCents, input.orderId);
    }

    insertAuditSync({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: "event_order.sent",
      entityType: "event_order",
      entityId: input.orderId,
      meta: {
        eventId: order.eventId,
        zoneId: order.zoneId,
        fromStatus: "BOZZA",
        toStatus: "INVIATO",
        overBudget,
        overBudgetCents,
        itemCount: items.length,
        totalCents: order.totalCents,
      },
      createdAt: now,
    });
  });

  try {
    runTx();
  } catch (e) {
    if (e instanceof StockInsufficientError) {
      return {
        ok: false,
        code: EVENT_ORDER_ERROR_CODES.STOCK_INSUFFICIENT,
        message: `Stock insufficiente per «${e.detail.productName}»: disponibili ${e.detail.available}, richiesti ${e.detail.requested}`,
        stockDetail: e.detail,
      };
    }
    if (e instanceof VersionConflictError) {
      return {
        ok: false,
        code: EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT,
        message: "Versione obsoleta — ricarica la pagina",
      };
    }
    throw e;
  }

  // NW: nuovo ordine inviato → avvisa il reparto cambusa (ruolo "cambusa"), in-app + push,
  // best-effort, escluso chi l'ha inviato. La vista cambusa si aggiorna comunque live via SSE:
  // la notifica serve quando lo schermo non è in primo piano. Non blocca la risposta.
  try {
    // Deep-link alla vista cambusa del club giusto: la riga in-app ricava lo slug dal
    // meta (clubSlug), il push apre direttamente `url`. Se lo slug manca → fallback "/app".
    const tenant = await tenantsRepo.findById(input.tenantId);
    const cambusaUrl = tenant ? `/app/club/${tenant.slug}/cambusa/ordini-serata` : "/app";
    const members = await userTenantsRepo.listMembersByTenant(input.tenantId);
    const label = order.orderType === "WALKIN" ? "walk-in" : "tavolo";
    for (const m of members) {
      if (m.role !== "cambusa" || m.userId === input.actorUserId) continue;
      createNotification({
        userId: m.userId,
        type: "event_order_new",
        title: "Nuovo ordine",
        body: `Ordine ${label} da preparare · € ${formatEurFromCents(order.totalCents)}`,
        meta: { orderId: input.orderId, eventId: order.eventId, clubSlug: tenant?.slug ?? null },
        url: cambusaUrl,
      });
    }
  } catch (err) {
    console.error("[event-orders.service] notify new order failed:", err);
  }

  return {
    ok: true,
    newVersion: input.expectedVersion + 1,
    eventId: order.eventId,
    overBudget,
    overBudgetCents,
  };
}

/**
 * INVIATO → LETTO. Solo cambio stato, nessun effetto stock (lo stock era già
 * impegnato in sendOrder via qty_reserved increment).
 */
export async function markOrderRead(input: {
  tenantId: string;
  orderId: string;
  expectedVersion: number;
  actorUserId: string;
}): Promise<{ ok: true; newVersion: number; eventId: string } | ServiceFailure> {
  const order = await eventOrdersRepo.getById(input.orderId);
  if (!order) return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Ordine non trovato" };
  if (order.tenantId !== input.tenantId) return { ok: false, code: EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH, message: "Ordine non appartiene a questo club" };
  if (order.status !== "INVIATO") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_IN_STATE,
      message: "Solo gli ordini INVIATI possono passare a LETTO",
    };
  }
  const eventCheck = await ensureEventIsOpen(input.tenantId, order.eventId);
  if (!eventCheck.ok) return eventCheck;

  const now = new Date().toISOString();
  const ok = eventOrdersRepo.updateStatusSync({
    id: input.orderId,
    newStatus: "LETTO",
    expectedVersion: input.expectedVersion,
    actorUserId: input.actorUserId,
    updatedAt: now,
  });
  if (!ok) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT,
      message: "Versione obsoleta — ricarica la pagina",
    };
  }
  insertAuditSync({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "event_order.read",
    entityType: "event_order",
    entityId: input.orderId,
    meta: {
      eventId: order.eventId,
      fromStatus: "INVIATO",
      toStatus: "LETTO",
    },
    createdAt: now,
  });
  return { ok: true, newVersion: input.expectedVersion + 1, eventId: order.eventId };
}

/**
 * INVIATO|LETTO → TERMINATO. Consumo fisico stock: per ogni riga
 *   UPDATE warehouse_stock
 *     SET quantity = quantity - N, qty_reserved = qty_reserved - N
 * Il qty_reserved era stato incrementato da sendOrder; sottraendolo qui torna
 * al netto, e quantity diminuisce di N (consumo reale). CHECK constraint DB su
 * quantity >= 0 e qty_reserved >= 0 garantiscono coerenza (impossibile andare
 * negativi se sendOrder è andato a buon fine).
 */
export async function markOrderDone(input: {
  tenantId: string;
  orderId: string;
  expectedVersion: number;
  actorUserId: string;
}): Promise<{ ok: true; newVersion: number; eventId: string } | ServiceFailure> {
  const order = await eventOrdersRepo.getById(input.orderId);
  if (!order) return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Ordine non trovato" };
  if (order.tenantId !== input.tenantId) return { ok: false, code: EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH, message: "Ordine non appartiene a questo club" };
  if (order.status !== "INVIATO" && order.status !== "LETTO") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_IN_STATE,
      message: "Solo gli ordini INVIATI o LETTI possono essere terminati",
    };
  }
  if (!order.zoneId) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ZONE_NOT_SET,
      message: "Zona ordine non impostata (anomalia, contattare supporto)",
    };
  }
  const eventCheck = await ensureEventIsOpen(input.tenantId, order.eventId);
  if (!eventCheck.ok) return eventCheck;

  const items = await eventOrderItemsRepo.listByOrderId(input.orderId);
  const now = new Date().toISOString();
  const zoneId = order.zoneId;

  const runTx = sqliteDb.transaction(() => {
    for (const item of items) {
      sqliteDb
        .prepare(
          `UPDATE warehouse_stock
             SET quantity = quantity - ?,
                 qty_reserved = qty_reserved - ?,
                 updated_at = ?
           WHERE zone_id = ? AND product_id = ?`
        )
        .run(item.quantity, item.quantity, now, zoneId, item.productId);
      // Nessun check sul changes: in INVIATO|LETTO la riga DEVE esistere
      // (sendOrder l'aveva matchata). Se per qualche anomalia di dati non c'è,
      // CHECK constraint sull'UPDATE garantirà comunque non-negatività.

      // Storico movimenti — Step 17: ogni riga consumata genera un movimento
      // ORDER_CONSUMED dalla zona ordini, source_id = orderId per tracciabilità.
      stockMovementsRepo.insertSync({
        tenantId: input.tenantId,
        type: "ORDER_CONSUMED",
        productId: item.productId,
        fromZoneId: zoneId,
        toZoneId: null,
        quantity: item.quantity,
        reason: null,
        note: null,
        sourceType: "event_order",
        sourceId: input.orderId,
        actorUserId: input.actorUserId,
        createdAt: now,
      });
    }
    const ok = eventOrdersRepo.updateStatusSync({
      id: input.orderId,
      newStatus: "TERMINATO",
      expectedVersion: input.expectedVersion,
      actorUserId: input.actorUserId,
      updatedAt: now,
    });
    if (!ok) throw new VersionConflictError();

    insertAuditSync({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: "event_order.done",
      entityType: "event_order",
      entityId: input.orderId,
      meta: {
        eventId: order.eventId,
        zoneId: order.zoneId,
        fromStatus: order.status,
        toStatus: "TERMINATO",
        itemCount: items.length,
      },
      createdAt: now,
    });
  });

  try {
    runTx();
  } catch (e) {
    if (e instanceof VersionConflictError) {
      return {
        ok: false,
        code: EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT,
        message: "Versione obsoleta — ricarica la pagina",
      };
    }
    throw e;
  }

  // NW4: ordine terminato → avvisa il cameriere che l'ha creato (in-app + push),
  // best-effort. Saltato se l'ha terminato lui stesso. Non blocca la risposta.
  if (order.createdByUserId && order.createdByUserId !== input.actorUserId) {
    try {
      createNotification({
        userId: order.createdByUserId,
        type: "event_order_done",
        title: "Ordine completato",
        body: "La cambusa ha terminato il tuo ordine.",
        meta: { orderId: order.id, eventId: order.eventId },
        url: "/app",
      });
    } catch (err) {
      console.error("[event-orders.service] notify order done failed:", err);
    }
  }

  return { ok: true, newVersion: input.expectedVersion + 1, eventId: order.eventId };
}

/**
 * RICONCILIAZIONE — termina un ordine rimasto INVIATO|LETTO su una serata GIÀ CHIUSA.
 *
 * Fuori dal flusso operativo normale (`markOrderDone` esige serata aperta, e una
 * serata chiusa non è riapribile) per sanare il caso "ho chiuso la serata
 * dimenticando di terminare un ordine": senza questa via l'ordine resterebbe per
 * sempre "in lavorazione", non entrerebbe mai nell'incasso e lo stock riservato
 * non verrebbe mai consumato.
 *
 * Replica ESATTAMENTE gli effetti di `markOrderDone` (scarico stock + movimento
 * ORDER_CONSUMED + stato TERMINATO + bump versione), riusando le stesse primitive
 * (`updateStatusSync`, `stockMovementsRepo.insertSync`, `insertAuditSync`), ma:
 *   - pretende che la serata sia `closed` (NON è una scorciatoia per serate aperte:
 *     lì si usa il flusso normale);
 *   - legge la versione corrente dell'ordine (nessun expectedVersion dal client);
 *   - traccia l'azione con audit dedicato `event_order.done.reconcile`.
 *
 * Pensata per uno script/comando amministrativo (vedi scripts/reconcile-closed-order.ts),
 * non per la UI operativa.
 */
export async function reconcileTerminateClosedOrder(input: {
  tenantId: string;
  orderId: string;
  actorUserId: string;
}): Promise<{ ok: true; newVersion: number; eventId: string } | ServiceFailure> {
  const order = await eventOrdersRepo.getById(input.orderId);
  if (!order) return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Ordine non trovato" };
  if (order.tenantId !== input.tenantId) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH, message: "Ordine non appartiene a questo club" };
  }
  if (order.status !== "INVIATO" && order.status !== "LETTO") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_IN_STATE,
      message: "Solo gli ordini INVIATI o LETTI possono essere terminati",
    };
  }
  if (!order.zoneId) {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ZONE_NOT_SET,
      message: "Zona ordine non impostata (anomalia, contattare supporto)",
    };
  }
  // Safety: consentito SOLO su serate chiuse. Sulle aperte si usa markOrderDone.
  const eventRow = await eventsRepo.getById(order.eventId);
  if (!eventRow || eventRow.tenantId !== input.tenantId) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Serata non trovata" };
  }
  if (eventRow.status !== "closed") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.EVENT_NOT_OPEN,
      message: "Riconciliazione consentita solo su serate chiuse; se la serata è aperta usa il flusso normale.",
    };
  }

  const items = await eventOrderItemsRepo.listByOrderId(input.orderId);
  const now = new Date().toISOString();
  const zoneId = order.zoneId;
  const expectedVersion = order.version;

  const runTx = sqliteDb.transaction(() => {
    for (const item of items) {
      sqliteDb
        .prepare(
          `UPDATE warehouse_stock
             SET quantity = quantity - ?,
                 qty_reserved = qty_reserved - ?,
                 updated_at = ?
           WHERE zone_id = ? AND product_id = ?`
        )
        .run(item.quantity, item.quantity, now, zoneId, item.productId);

      stockMovementsRepo.insertSync({
        tenantId: input.tenantId,
        type: "ORDER_CONSUMED",
        productId: item.productId,
        fromZoneId: zoneId,
        toZoneId: null,
        quantity: item.quantity,
        reason: null,
        note: "riconciliazione post-chiusura serata",
        sourceType: "event_order",
        sourceId: input.orderId,
        actorUserId: input.actorUserId,
        createdAt: now,
      });
    }

    const ok = eventOrdersRepo.updateStatusSync({
      id: input.orderId,
      newStatus: "TERMINATO",
      expectedVersion,
      actorUserId: input.actorUserId,
      updatedAt: now,
    });
    if (!ok) throw new VersionConflictError();

    insertAuditSync({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: "event_order.done.reconcile",
      entityType: "event_order",
      entityId: input.orderId,
      meta: {
        eventId: order.eventId,
        zoneId: order.zoneId,
        fromStatus: order.status,
        toStatus: "TERMINATO",
        itemCount: items.length,
        reconciledAfterClose: true,
      },
      createdAt: now,
    });
  });

  try {
    runTx();
  } catch (e) {
    if (e instanceof VersionConflictError) {
      return { ok: false, code: EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT, message: "Versione obsoleta — riprova" };
    }
    throw e;
  }

  return { ok: true, newVersion: expectedVersion + 1, eventId: order.eventId };
}

/**
 * RICONCILIAZIONE — annulla un ordine rimasto INVIATO|LETTO su una serata GIÀ CHIUSA.
 *
 * Gemello di {@link reconcileTerminateClosedOrder} per il caso "l'ordine NON è stato
 * servito": rilascia la riserva stock (`qty_reserved -= N`, la giacenza fisica non
 * era stata scalata) e porta l'ordine ad ANNULLATO con motivo, così non conta più
 * come "in lavorazione". Consentito SOLO su serate chiuse; motivo obbligatorio.
 * Audit dedicato `event_order.cancelled.reconcile`.
 */
export async function reconcileCancelClosedOrder(input: {
  tenantId: string;
  orderId: string;
  actorUserId: string;
  reason: string;
}): Promise<{ ok: true; newVersion: number; eventId: string } | ServiceFailure> {
  const trimmedReason = input.reason?.trim() ?? "";
  const order = await eventOrdersRepo.getById(input.orderId);
  if (!order) return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Ordine non trovato" };
  if (order.tenantId !== input.tenantId) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH, message: "Ordine non appartiene a questo club" };
  }
  if (order.status !== "INVIATO" && order.status !== "LETTO") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_IN_STATE,
      message: "Solo gli ordini INVIATI o LETTI possono essere annullati",
    };
  }
  const eventRow = await eventsRepo.getById(order.eventId);
  if (!eventRow || eventRow.tenantId !== input.tenantId) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Serata non trovata" };
  }
  if (eventRow.status !== "closed") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.EVENT_NOT_OPEN,
      message: "Riconciliazione consentita solo su serate chiuse; se la serata è aperta usa il flusso normale.",
    };
  }
  if (trimmedReason.length === 0) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.CANCEL_REASON_REQUIRED, message: "Motivo annullamento obbligatorio" };
  }
  if (trimmedReason.length > 500) {
    return { ok: false, code: EVENT_ORDER_ERROR_CODES.BAD_REQUEST, message: "Motivo annullamento troppo lungo (max 500 caratteri)" };
  }

  const items = await eventOrderItemsRepo.listByOrderId(input.orderId);
  const now = new Date().toISOString();
  const zoneId = order.zoneId;
  const expectedVersion = order.version;

  const runTx = sqliteDb.transaction(() => {
    if (zoneId) {
      // Rilascio riserva: la giacenza fisica NON era stata scalata (solo riservata da sendOrder).
      for (const item of items) {
        sqliteDb
          .prepare(
            `UPDATE warehouse_stock
               SET qty_reserved = qty_reserved - ?, updated_at = ?
             WHERE zone_id = ? AND product_id = ?`
          )
          .run(item.quantity, now, zoneId, item.productId);
      }
    }

    const ok = eventOrdersRepo.updateStatusSync({
      id: input.orderId,
      newStatus: "ANNULLATO",
      expectedVersion,
      actorUserId: input.actorUserId,
      updatedAt: now,
      cancelledReason: trimmedReason,
    });
    if (!ok) throw new VersionConflictError();

    insertAuditSync({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: "event_order.cancelled.reconcile",
      entityType: "event_order",
      entityId: input.orderId,
      meta: {
        eventId: order.eventId,
        fromStatus: order.status,
        toStatus: "ANNULLATO",
        reason: trimmedReason,
        reconciledAfterClose: true,
      },
      createdAt: now,
    });
  });

  try {
    runTx();
  } catch (e) {
    if (e instanceof VersionConflictError) {
      return { ok: false, code: EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT, message: "Versione obsoleta — riprova" };
    }
    throw e;
  }

  return { ok: true, newVersion: expectedVersion + 1, eventId: order.eventId };
}

/** Riga per la UI di riconciliazione: un ordine INVIATO|LETTO su serata chiusa. */
export type ReconcilableOrder = {
  id: string;
  status: "INVIATO" | "LETTO";
  totalCents: number;
  zoneName: string | null;
  itemsSummary: string;
};

/**
 * Ordini rimasti "in lavorazione" (INVIATO|LETTO) su una serata GIÀ CHIUSA — quelli
 * che alimentano il modale di riconciliazione in Analytics. Vuoto se la serata è
 * aperta o non ha ordini appesi.
 */
export async function listReconcilableOrdersForClosedEvent(
  tenantId: string,
  eventId: string
): Promise<ReconcilableOrder[]> {
  const rows = sqliteDb
    .prepare(
      `SELECT o.id AS id, o.status AS status, o.total_cents AS totalCents, z.name AS zoneName
         FROM event_orders o
         JOIN events e ON e.id = o.event_id
         LEFT JOIN warehouse_zones z ON z.id = o.zone_id
        WHERE o.tenant_id = ? AND o.event_id = ?
          AND e.status = 'closed'
          AND o.status IN ('INVIATO', 'LETTO')
        ORDER BY o.created_at ASC`
    )
    .all(tenantId, eventId) as Array<{
    id: string;
    status: "INVIATO" | "LETTO";
    totalCents: number;
    zoneName: string | null;
  }>;

  return rows.map((r) => {
    const items = sqliteDb
      .prepare(
        `SELECT name_snapshot AS name, quantity
           FROM event_order_items
          WHERE order_id = ?
          ORDER BY created_at ASC`
      )
      .all(r.id) as Array<{ name: string | null; quantity: number }>;
    const itemsSummary = items.map((it) => `${it.name ?? "Prodotto"} × ${it.quantity}`).join(", ");
    return { id: r.id, status: r.status, totalCents: r.totalCents, zoneName: r.zoneName, itemsSummary };
  });
}

/**
 * → ANNULLATO. Comportamento dipende dallo stato sorgente:
 *   BOZZA → solo cambio stato (lo stock non era impegnato).
 *   INVIATO|LETTO → ripristino reserved: qty_reserved -= N per ogni riga.
 *   TERMINATO → vietato (decisione spec: ANNULLATO ammesso solo PRE-TERMINATO).
 *   ANNULLATO → idempotenza vietata (errore esplicito).
 *
 * `reason` testuale obbligatorio (decisione 2026-05-17, audit).
 *
 * Nota: cancel valido anche se la serata è già chiusa? Per ora richiediamo
 * serata APERTA per coerenza con le altre transizioni; cleanup post-chiusura
 * va gestito dal flusso di chiusura serata, non da cancelOrder ad-hoc.
 */
export async function cancelOrder(input: {
  tenantId: string;
  orderId: string;
  expectedVersion: number;
  actorUserId: string;
  reason: string;
}): Promise<
  | { ok: true; newVersion: number; deleted: boolean; eventId: string }
  | ServiceFailure
> {
  const trimmedReason = input.reason?.trim() ?? "";

  const order = await eventOrdersRepo.getById(input.orderId);
  if (!order) return { ok: false, code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_FOUND, message: "Ordine non trovato" };
  if (order.tenantId !== input.tenantId) return { ok: false, code: EVENT_ORDER_ERROR_CODES.TENANT_MISMATCH, message: "Ordine non appartiene a questo club" };

  if (order.status === "TERMINATO" || order.status === "ANNULLATO") {
    return {
      ok: false,
      code: EVENT_ORDER_ERROR_CODES.ORDER_NOT_IN_STATE,
      message: `Un ordine in stato ${order.status} non può essere annullato`,
    };
  }

  const eventCheck = await ensureEventIsOpen(input.tenantId, order.eventId);
  if (!eventCheck.ok) return eventCheck;

  // Pre-leggo le righe per due motivi:
  //   1. decidere se è una BOZZA vuota (status='BOZZA' && 0 righe) → DELETE definitivo
  //      invece di UPDATE a ANNULLATO. Una bozza senza alcuna riga non ha audit trail
  //      utile, sporcherebbe solo lo storico. (Decisione 2026-05-18)
  //   2. ripristinare reserved se stato era INVIATO|LETTO.
  const allItems = await eventOrderItemsRepo.listByOrderId(input.orderId);
  const isEmptyDraft = order.status === "BOZZA" && allItems.length === 0;
  const needsStockRestore = order.status === "INVIATO" || order.status === "LETTO";

  // Motivo obbligatorio SOLO se l'ordine non è una bozza vuota (vuota=cancellazione
  // immediata, nessuna traccia, nessun motivo da registrare).
  if (!isEmptyDraft) {
    if (trimmedReason.length === 0) {
      return {
        ok: false,
        code: EVENT_ORDER_ERROR_CODES.CANCEL_REASON_REQUIRED,
        message: "Motivo annullamento obbligatorio",
      };
    }
    if (trimmedReason.length > 500) {
      return {
        ok: false,
        code: EVENT_ORDER_ERROR_CODES.BAD_REQUEST,
        message: "Motivo annullamento troppo lungo (max 500 caratteri)",
      };
    }
  }

  const now = new Date().toISOString();
  const zoneId = order.zoneId;

  const runTx = sqliteDb.transaction(() => {
    if (needsStockRestore && zoneId) {
      for (const item of allItems) {
        sqliteDb
          .prepare(
            `UPDATE warehouse_stock
               SET qty_reserved = qty_reserved - ?, updated_at = ?
             WHERE zone_id = ? AND product_id = ?`
          )
          .run(item.quantity, now, zoneId, item.productId);
      }
    }

    if (isEmptyDraft) {
      // DELETE definitivo. Optimistic concurrency via WHERE version=?.
      // event_order_items.order_id ha ON DELETE CASCADE (ma per definizione qui = 0 righe).
      const result = sqliteDb
        .prepare(`DELETE FROM event_orders WHERE id = ? AND version = ?`)
        .run(input.orderId, input.expectedVersion);
      if (result.changes === 0) throw new VersionConflictError();
    } else {
      const ok = eventOrdersRepo.updateStatusSync({
        id: input.orderId,
        newStatus: "ANNULLATO",
        expectedVersion: input.expectedVersion,
        actorUserId: input.actorUserId,
        updatedAt: now,
        cancelledReason: trimmedReason,
      });
      if (!ok) throw new VersionConflictError();

      insertAuditSync({
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        action: "event_order.cancelled",
        entityType: "event_order",
        entityId: input.orderId,
        meta: {
          eventId: order.eventId,
          fromStatus: order.status,
          toStatus: "ANNULLATO",
          reason: trimmedReason,
        },
        createdAt: now,
      });
    }
  });

  try {
    runTx();
  } catch (e) {
    if (e instanceof VersionConflictError) {
      return {
        ok: false,
        code: EVENT_ORDER_ERROR_CODES.VERSION_CONFLICT,
        message: "Versione obsoleta — ricarica la pagina",
      };
    }
    throw e;
  }

  return { ok: true, newVersion: input.expectedVersion + 1, deleted: isEmptyDraft, eventId: order.eventId };
}
