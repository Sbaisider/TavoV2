/**
 * Stato client dello stream SSE serata (B.9): SerataRealtimeBridge marca lo stream
 * "vivo" a ogni evento ricevuto (connected/sync/hb); il polling watchdog di
 * SerataLiveMap salta il fetch finché lo stream è fresco.
 *
 * Finestra 40s > heartbeat server 25s: un heartbeat perso non fa scattare il polling.
 */

const lastAliveByEventId = new Map<string, number>();

export const SERATA_STREAM_FRESH_MS = 40_000;

export function markSerataStreamAlive(eventId: string): void {
  lastAliveByEventId.set(eventId, Date.now());
}

export function clearSerataStreamAlive(eventId: string): void {
  lastAliveByEventId.delete(eventId);
}

export function isSerataStreamFresh(eventId: string): boolean {
  const t = lastAliveByEventId.get(eventId);
  return t != null && Date.now() - t < SERATA_STREAM_FRESH_MS;
}
