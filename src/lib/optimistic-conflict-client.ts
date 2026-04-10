/**
 * Task 5.6 — UX conflitti multi-client: riconoscimento stale write e riallineamento dati serata.
 * Non modifica contratti API; opera sul JSON già restituito dalle route.
 */

import {
  LIVE_TABLE_STALE_WRITE_CODE,
  RESERVATION_STALE_WRITE_CODE,
} from "@/lib/optimistic-write-codes";
import { SERATA_LIVE_SYNC, SERATA_RESERVATIONS_SYNC, type SerataSyncDetail } from "@/lib/serata-sync-events";
import {
  parseStructuredApiError,
  type ApiResultEnvelope,
} from "@/lib/structured-api-error";
import {
  recordOptimisticWriteOutcome,
  type OptimisticEntityType,
} from "@/lib/optimistic-write-telemetry";

export type { ApiResultEnvelope } from "@/lib/structured-api-error";

export const STALE_WRITE_USER_MESSAGES = {
  reservation:
    "Questa prenotazione è stata aggiornata da un altro operatore. Abbiamo ricaricato i dati più recenti.",
  live: "Questo tavolo è stato aggiornato da un altro operatore. Abbiamo ricaricato lo stato più recente.",
} as const;

export type StaleWriteDomain = keyof typeof STALE_WRITE_USER_MESSAGES;

export { parseStructuredApiError } from "@/lib/structured-api-error";

/** True se il body di errore API indica conflitto ottimistico (Task 5.4). */
export function isStaleWriteApiPayload(data: ApiResultEnvelope): boolean {
  return getStaleWriteDomainFromApiPayload(data) != null;
}

export function getStaleWriteDomainFromApiPayload(data: ApiResultEnvelope): StaleWriteDomain | null {
  if (data?.ok) return null;
  const parsed = parseStructuredApiError(data.error);
  if (!parsed) return null;
  if (parsed.code === RESERVATION_STALE_WRITE_CODE) return "reservation";
  if (parsed.code === LIVE_TABLE_STALE_WRITE_CODE) return "live";
  return null;
}

/** `currentUpdatedAt` dal payload errore (solo uso interno / sync). */
export function readStaleWriteCurrentUpdatedAt(data: { error?: unknown }): string | undefined {
  const parsed = parseStructuredApiError(data.error);
  if (!parsed?.details || typeof parsed.details !== "object") return undefined;
  const d = parsed.details as Record<string, unknown>;
  const v = d.currentUpdatedAt;
  return typeof v === "string" ? v : undefined;
}

export function dispatchSerataDataRealign(eventId: string): void {
  if (typeof window === "undefined") return;
  const detail: SerataSyncDetail = { eventId };
  window.dispatchEvent(new CustomEvent<SerataSyncDetail>(SERATA_LIVE_SYNC, { detail }));
  window.dispatchEvent(new CustomEvent<SerataSyncDetail>(SERATA_RESERVATIONS_SYNC, { detail }));
}

/**
 * Se la risposta è uno stale write noto: dispatch riallineamento elenco/piantina e messaggio UX.
 * @returns `handled: true` se il chiamante deve mostrare `userMessage` e non il fallback generico.
 */
/** Suggerimenti opzionali per telemetria (source/route); `entityType` è dedotto dal codice stale. */
export type StaleWriteTelemetryHint = Partial<Pick<{ source: string; routePath: string }, "source" | "routePath">>;

export function tryHandleStaleWriteApiResponse(
  data: ApiResultEnvelope,
  eventId: string | null | undefined,
  telemetry?: StaleWriteTelemetryHint
): { handled: true; userMessage: string } | { handled: false } {
  const domain = getStaleWriteDomainFromApiPayload(data);
  if (!domain) return { handled: false };
  const parsed = parseStructuredApiError(data.error);
  const entityType: OptimisticEntityType = domain === "reservation" ? "reservation" : "live_table";
  recordOptimisticWriteOutcome("stale", {
    entityType,
    source: telemetry?.source ?? "unspecified",
    routePath: telemetry?.routePath ?? "unspecified",
    errorCode: parsed?.code,
  });
  if (eventId) dispatchSerataDataRealign(eventId);
  return { handled: true, userMessage: STALE_WRITE_USER_MESSAGES[domain] };
}

export function getGenericMutationErrorMessage(
  data: { error?: unknown },
  fallback: string
): string {
  const err = data.error;
  if (typeof err === "object" && err !== null) {
    const m = (err as Record<string, unknown>).message;
    if (typeof m === "string" && m.trim()) return m;
  }
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}
