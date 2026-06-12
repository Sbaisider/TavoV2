/**
 * Bus pub/sub in-memory per la sincronizzazione realtime multi-client della serata (B.9).
 *
 * Le route di mutazione (prenotazioni, live tables) pubblicano un segnale coarse-grained
 * "qualcosa è cambiato in questi domini per questo evento"; la route SSE
 * `/api/club/[clubSlug]/serata-stream` lo inoltra ai client connessi, che rifanno il fetch.
 * Nessun payload di merge: il modello resta "segnale → refetch" (vedi
 * docs/multi-client-sync-strategy-analysis.md §7 — niente merge server-side).
 *
 * Adatto al deploy attuale: istanza Node singola con SQLite locale (stesso vincolo di
 * rate-limit.ts). Con deploy multi-istanza servirà un backend condiviso (es. Redis pub/sub);
 * le firme di subscribe/publish sono pensate per restare identiche.
 *
 * Stato su `globalThis` per sopravvivere all'HMR di `next dev` (la route SSE e le route di
 * mutazione possono essere ricompilate in moduli separati).
 */

export type SerataSyncDomain = "reservations" | "live" | "tables" | "orders";

export type SerataSyncMessage = {
  eventId: string;
  domains: SerataSyncDomain[];
  ts: number;
};

type SerataSyncListener = (msg: SerataSyncMessage) => void;

type BusState = {
  channels: Map<string, Set<SerataSyncListener>>;
};

const GLOBAL_KEY = Symbol.for("tavo.serata-sync-bus");

function getState(): BusState {
  const g = globalThis as typeof globalThis & { [GLOBAL_KEY]?: BusState };
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = { channels: new Map() };
  }
  return g[GLOBAL_KEY];
}

function channelKey(tenantId: string, eventId: string): string {
  return `${tenantId}:${eventId}`;
}

/**
 * Registra un listener per (tenant, evento). Ritorna la funzione di unsubscribe
 * (idempotente: chiamarla più volte non ha effetti collaterali).
 */
export function subscribeSerataSync(
  tenantId: string,
  eventId: string,
  listener: SerataSyncListener
): () => void {
  const state = getState();
  const key = channelKey(tenantId, eventId);
  let set = state.channels.get(key);
  if (!set) {
    set = new Set();
    state.channels.set(key, set);
  }
  set.add(listener);

  return () => {
    const current = state.channels.get(key);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) state.channels.delete(key);
  };
}

/**
 * Notifica tutti i client sottoscritti su (tenant, evento). Fire-and-forget:
 * un listener che lancia non interrompe gli altri né il chiamante.
 */
export function publishSerataSync(
  tenantId: string,
  eventId: string,
  domains: SerataSyncDomain[]
): void {
  const set = getState().channels.get(channelKey(tenantId, eventId));
  if (!set || set.size === 0) return;
  const msg: SerataSyncMessage = { eventId, domains, ts: Date.now() };
  for (const listener of set) {
    try {
      listener(msg);
    } catch {
      /* il client SSE rotto viene chiuso dal suo abort handler */
    }
  }
}

/** Numero di sottoscrittori attivi su (tenant, evento) — diagnostica e test. */
export function countSerataSyncSubscribers(tenantId: string, eventId: string): number {
  return getState().channels.get(channelKey(tenantId, eventId))?.size ?? 0;
}
