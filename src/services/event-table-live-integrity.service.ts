import "server-only";
/**
 * Re-export stabile per `purgeStaleEventTableLiveRowsForTenant`.
 * Implementazione e unico writer: `live-table.service.ts`.
 * Policy eccezioni: `docs/event-table-live-exceptions-policy.md` (questo modulo non muta DB da sé).
 */

export type { PurgeStaleEventTableLiveResult } from "./live-table.service";
export { purgeStaleEventTableLiveRowsForTenant } from "./live-table.service";
