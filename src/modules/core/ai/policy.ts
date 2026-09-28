/**
 * TS-2.1 — Policy di sensibilità e anonimizzazione (G-07).
 *
 * - `restricted` non raggiunge MAI un provider esterno: senza provider locale
 *   la chiamata fallisce in chiusura (PROVIDER_UNAVAILABLE), senza fallback.
 * - `confidential` va a un provider esterno solo con consenso del tenant
 *   (allow_external_confidential), altrimenti AI_CONSENT_REQUIRED.
 * - Il testo diretto a un provider esterno passa dall'anonimizzatore v0
 *   (regex per email, telefoni, codice fiscale, P.IVA, IBAN). Per le immagini
 *   decide il consenso: niente OCR locale in v0.
 */
import type { AiSensitivity, TenantAiPolicy } from "./ports";
import { AI_ERROR_CODES, type AiErrorCode } from "./errors";

export function checkSensitivityAllowsProvider(args: {
  sensitivity: AiSensitivity;
  providerExternal: boolean;
  policy: TenantAiPolicy;
}): { allowed: true } | { allowed: false; code: AiErrorCode } {
  if (!args.providerExternal) return { allowed: true };
  if (args.sensitivity === "restricted") {
    // Fail-closed: il dato non esce, punto (G-07).
    return { allowed: false, code: AI_ERROR_CODES.PROVIDER_UNAVAILABLE };
  }
  if (args.sensitivity === "confidential" && !args.policy.allowExternalConfidential) {
    return { allowed: false, code: AI_ERROR_CODES.AI_CONSENT_REQUIRED };
  }
  return { allowed: true };
}

/* --- Anonimizzazione v0 (solo testo verso provider esterni) --- */

const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]{2,}/gi;
/** Telefoni italiani e internazionali: 8+ cifre con separatori, prefisso +/00 opzionale. */
const PHONE_RE = /(?<![\d/])(?:\+|00)?\d[\d ().\-]{6,}\d(?![\d/])/g;
const CODICE_FISCALE_RE = /\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/gi;
const PARTITA_IVA_RE = /\b(?:IT\s?)?\d{11}\b/g;
const IBAN_RE = /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g;

export function anonymizeTextForExternalProvider(text: string): string {
  return text
    .replace(EMAIL_RE, "[EMAIL]")
    .replace(IBAN_RE, "[IBAN]")
    .replace(CODICE_FISCALE_RE, "[CF]")
    .replace(PARTITA_IVA_RE, "[PIVA]")
    .replace(PHONE_RE, (m) => (m.replace(/\D/g, "").length >= 8 ? "[TEL]" : m));
}
