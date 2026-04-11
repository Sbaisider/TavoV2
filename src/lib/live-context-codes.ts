/**
 * Codici errore contesto serata/live. Modulo **solo costanti** — importabile da client senza tirare dentro DB/SQLite.
 */

export const LIVE_CONTEXT_CODES = {
  NO_ACTIVE_EVENT: "NO_ACTIVE_EVENT",
  EVENT_NOT_OPEN: "EVENT_NOT_OPEN",
  EVENT_CLOSED: "EVENT_CLOSED",
  EVENT_NOT_FOUND: "EVENT_NOT_FOUND",
  /** draft / cancelled / stato non utilizzabile per mutazioni su serata */
  EVENT_NOT_OPERABLE: "EVENT_NOT_OPERABLE",
} as const;

export type LiveContextCode = (typeof LIVE_CONTEXT_CODES)[keyof typeof LIVE_CONTEXT_CODES];
