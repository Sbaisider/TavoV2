/**
 * Client helpers per il OrderComposerModal — wrapper attorno alle API REST
 * di Ordini (Fasi 1/2/3) con tipi forti e gestione uniforme degli errori.
 *
 * Convenzioni:
 *   - Tutte le funzioni ritornano un Result tipo `{ ok: true, data } | { ok: false, code, message, details? }`.
 *   - L'envelope HTTP `{ ok, data | error, requestId }` viene normalizzato qui.
 *   - 401/403/5xx finiscono come `{ ok: false, code: "...", message: "..." }`; il consumer mostra toast.
 */

type Envelope<T> =
  | { ok: true; data: T; requestId?: string }
  | { ok: false; error: { code: string; message: string; details?: unknown }; requestId?: string };

type Result<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string; details?: unknown };

async function request<T>(
  path: string,
  init?: RequestInit & { method?: "GET" | "POST" | "PATCH" | "DELETE" }
): Promise<Result<T>> {
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: "include",
      cache: "no-store",
      ...init,
      headers: init?.body ? { "Content-Type": "application/json", ...(init?.headers ?? {}) } : init?.headers,
    });
  } catch (err) {
    return {
      ok: false,
      code: "NETWORK_ERROR",
      message: err instanceof Error ? err.message : "Errore di rete",
    };
  }

  const json = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok || !json?.ok) {
    if (json && !json.ok) {
      return {
        ok: false,
        code: json.error.code,
        message: json.error.message,
        details: json.error.details,
      };
    }
    return { ok: false, code: "HTTP_ERROR", message: `HTTP ${res.status}` };
  }
  return { ok: true, data: json.data };
}

// --- Types ---

export type ZoneLite = {
  id: string;
  name: string;
  sortOrder: number;
  activeForOrders: boolean;
  isMainWarehouse: boolean;
  locationId: string;
};

export type StockProductRow = {
  productId: string;
  productName: string;
  productCategory: string;
  productVolumeLabel: string | null;
  productImageUrl: string | null;
  defaultPriceCents: number;
  quantity: number;
  qtyReserved: number;
  available: number;
};

export type OrderItemRow = {
  id: string;
  orderId: string;
  productId: string;
  nameSnapshot: string;
  unitPriceCentsSnapshot: number;
  quantity: number;
  notes: string | null;
  createdAt: string;
};

export type OrderDetail = {
  order: {
    id: string;
    tenantId: string;
    eventId: string;
    reservationId: string | null;
    orderType: "TABLE" | "WALKIN";
    status: "BOZZA" | "INVIATO" | "LETTO" | "TERMINATO" | "ANNULLATO";
    zoneId: string | null;
    version: number;
    totalCents: number;
    /** Over-budget (marcato all'invio): true se il totale ha superato il budget del tavolo. */
    overBudget: boolean;
    /** Differenza (centesimi) totale − budget, snapshot all'invio. 0 se non over-budget. */
    overBudgetCents: number;
    sourceUi: string;
    createdByUserId: string;
    statusChangedAt: string | null;
    statusChangedByUserId: string | null;
    cancelledReason: string | null;
    createdAt: string;
    updatedAt: string;
  };
  items: OrderItemRow[];
  /** Budget tavolo in centesimi (somma prezzi paganti), o null se non applicabile. */
  budgetCents: number | null;
};

// --- API calls ---

export function fetchZonesForOrders(clubSlug: string, locationId?: string) {
  const qs = new URLSearchParams({ forOrders: "1" });
  if (locationId) qs.set("locationId", locationId);
  return request<ZoneLite[]>(`/api/club/${clubSlug}/warehouse-zones?${qs.toString()}`);
}

export function fetchStockForZone(clubSlug: string, zoneId: string) {
  // Ondata 2B: il composer ordini deve mostrare SOLO i prodotti in menù.
  // L'endpoint filtra lato server via products.menu_visible quando passa il flag.
  return request<StockProductRow[]>(
    `/api/club/${clubSlug}/warehouse-stock?zoneId=${encodeURIComponent(zoneId)}&menuVisibleOnly=1`
  );
}

export function fetchOrderDetail(clubSlug: string, orderId: string) {
  return request<OrderDetail>(
    `/api/club/${clubSlug}/event-orders/${encodeURIComponent(orderId)}`
  );
}

export function createWalkinDraft(clubSlug: string, eventId: string, idempotencyKey?: string) {
  return request<{ orderId: string }>(
    `/api/club/${clubSlug}/event-orders/walkin`,
    {
      method: "POST",
      body: JSON.stringify({ eventId }),
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    }
  );
}

export function setOrderZone(
  clubSlug: string,
  orderId: string,
  zoneId: string,
  expectedVersion: number
) {
  return request<{ newVersion: number }>(
    `/api/club/${clubSlug}/event-orders/${encodeURIComponent(orderId)}/zone`,
    { method: "PATCH", body: JSON.stringify({ zoneId, expectedVersion }) }
  );
}

export function addOrderItem(
  clubSlug: string,
  orderId: string,
  payload: { productId: string; quantity: number; notes?: string | null; expectedVersion: number },
  idempotencyKey?: string
) {
  return request<{ itemId: string; newVersion: number; totalCents: number }>(
    `/api/club/${clubSlug}/event-orders/${encodeURIComponent(orderId)}/items`,
    {
      method: "POST",
      body: JSON.stringify(payload),
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    }
  );
}

export function updateOrderItem(
  clubSlug: string,
  orderId: string,
  itemId: string,
  payload: { quantity?: number; notes?: string | null; expectedVersion: number }
) {
  return request<{ newVersion: number; totalCents: number }>(
    `/api/club/${clubSlug}/event-orders/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}`,
    { method: "PATCH", body: JSON.stringify(payload) }
  );
}

export function removeOrderItem(
  clubSlug: string,
  orderId: string,
  itemId: string,
  expectedVersion: number
) {
  return request<{ newVersion: number; totalCents: number }>(
    `/api/club/${clubSlug}/event-orders/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}?expectedVersion=${expectedVersion}`,
    { method: "DELETE" }
  );
}

export function sendOrder(
  clubSlug: string,
  orderId: string,
  expectedVersion: number,
  idempotencyKey?: string,
  confirmOverBudget?: boolean
) {
  return request<{ newVersion: number; overBudget: boolean; overBudgetCents: number }>(
    `/api/club/${clubSlug}/event-orders/${encodeURIComponent(orderId)}/send`,
    {
      method: "POST",
      body: JSON.stringify({ expectedVersion, confirmOverBudget: confirmOverBudget === true }),
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    }
  );
}

export function markOrderRead(
  clubSlug: string,
  orderId: string,
  expectedVersion: number,
  idempotencyKey?: string
) {
  return request<{ newVersion: number }>(
    `/api/club/${clubSlug}/event-orders/${encodeURIComponent(orderId)}/mark-read`,
    {
      method: "POST",
      body: JSON.stringify({ expectedVersion }),
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    }
  );
}

export function markOrderDone(
  clubSlug: string,
  orderId: string,
  expectedVersion: number,
  idempotencyKey?: string
) {
  return request<{ newVersion: number }>(
    `/api/club/${clubSlug}/event-orders/${encodeURIComponent(orderId)}/mark-done`,
    {
      method: "POST",
      body: JSON.stringify({ expectedVersion }),
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    }
  );
}

export function cancelOrder(
  clubSlug: string,
  orderId: string,
  expectedVersion: number,
  reason: string
) {
  // `deleted: true` viene ritornato dal server quando la cancellazione era su una
  // BOZZA vuota → l'ordine è stato eliminato definitivamente (no traccia ANNULLATO).
  return request<{ newVersion: number; deleted: boolean }>(
    `/api/club/${clubSlug}/event-orders/${encodeURIComponent(orderId)}/cancel`,
    { method: "POST", body: JSON.stringify({ expectedVersion, reason }) }
  );
}
