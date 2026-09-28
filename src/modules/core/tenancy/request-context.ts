/**
 * TS-1.2 — Contesto di richiesta su AsyncLocalStorage (G-09, P-01).
 *
 * `withTenantRoute` apre il contesto per ogni richiesta; service e repository
 * lo leggono con `getRequestContext()` invece di farsi passare requestId,
 * tenantId e userId a mano. Da TS-3.2 alimenta i campi standard
 * created_by/updated_by, da TS-4.3 i log strutturati, da TS-5.2 il set della
 * variabile RLS su PostgreSQL.
 *
 * Node-only (async_hooks): non importarlo da codice client né dal middleware edge.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type RequestContext = {
  requestId: string;
  tenantId?: string;
  userId?: string;
  /** Come si è autenticato il chiamante (dalla claim `via` della sessione). */
  via?: "password" | "oauth" | "pin";
  /** Modulo risolto dal path (es. `club`), pronto per `/app/t/[tenantSlug]/<modulo>` (ADR-002). */
  module?: string;
};

const storage = new AsyncLocalStorage<RequestContext>();

/** Esegue `fn` con `ctx` come contesto corrente (annidabile; ripristina l'esterno all'uscita). */
export function runWithRequestContext<T>(ctx: RequestContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

/** Contesto della richiesta corrente, o undefined fuori da `runWithRequestContext`. */
export function getRequestContext(): RequestContext | undefined {
  return storage.getStore();
}
