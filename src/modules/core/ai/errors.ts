/**
 * TS-2.1 — Codici d'errore del gateway AI (G-06..G-08).
 * Client-safe: solo costanti e tipi.
 */
export const AI_ERROR_CODES = {
  AI_DISABLED: "AI_DISABLED",
  TASK_NOT_ALLOWED: "TASK_NOT_ALLOWED",
  AI_CONSENT_REQUIRED: "AI_CONSENT_REQUIRED",
  BUDGET_EXCEEDED: "BUDGET_EXCEEDED",
  RATE_LIMITED: "RATE_LIMITED",
  INPUT_INVALID: "INPUT_INVALID",
  PROVIDER_UNAVAILABLE: "PROVIDER_UNAVAILABLE",
  TIMEOUT: "TIMEOUT",
  REFUSED: "REFUSED",
  OUTPUT_INVALID: "OUTPUT_INVALID",
  OUTPUT_TRUNCATED: "OUTPUT_TRUNCATED",
} as const;

export type AiErrorCode = (typeof AI_ERROR_CODES)[keyof typeof AI_ERROR_CODES];

/** Messaggi standard (mai i messaggi interni del provider: quelli vanno a reportError). */
export const AI_ERROR_MESSAGES: Record<AiErrorCode, string> = {
  AI_DISABLED: "L'AI non è attiva per questo spazio",
  TASK_NOT_ALLOWED: "Operazione AI non prevista dal piano",
  AI_CONSENT_REQUIRED: "Serve il consenso all'invio dei dati a un provider esterno",
  BUDGET_EXCEEDED: "Budget AI mensile esaurito",
  RATE_LIMITED: "Troppe richieste AI, riprova tra poco",
  INPUT_INVALID: "Input non valido per questa operazione",
  PROVIDER_UNAVAILABLE: "Servizio AI momentaneamente non disponibile",
  TIMEOUT: "L'operazione AI ha superato il tempo massimo",
  REFUSED: "Il modello ha rifiutato la richiesta",
  OUTPUT_INVALID: "Risposta del modello non valida",
  OUTPUT_TRUNCATED: "Risposta del modello troncata: riprova o riduci l'input",
};
