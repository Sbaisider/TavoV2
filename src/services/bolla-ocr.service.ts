import "server-only";
import { aiGateway } from "@/modules/core/ai/gateway";
import { AI_ERROR_CODES, type AiErrorCode } from "@/modules/core/ai/errors";
import {
  BollaPreviewSchema,
  DDT_EXTRACT_TASK_KEY,
  DDT_MAX_IMAGE_BYTES,
} from "@/modules/core/ai/tasks/inventory-ddt-extract.task";

/**
 * Service di estrazione dati da bolle DDT italiane.
 *
 * TS-2.2: niente più SDK qui — tutto passa da aiGateway.run con il task
 * registrato `inventory.ddt_extract` (prompt versionato, structured outputs,
 * budget, consenso, log su ai_requests). Questo file mappa i codici del
 * gateway sui codici di dominio dell'OCR e conserva l'API usata da route e
 * client. Schema e tipi vivono nel task e vengono ri-esportati da qui.
 */

export { BollaPreviewSchema };
export type {
  BollaLine,
  BollaPreview,
} from "@/modules/core/ai/tasks/inventory-ddt-extract.task";

// --- Error codes di dominio ---

export const BOLLA_OCR_ERROR_CODES = {
  CONFIG_MISSING: "CONFIG_MISSING",           // nessun provider configurato / AI spenta
  AI_CONSENT_REQUIRED: "AI_CONSENT_REQUIRED", // serve il consenso all'invio esterno (G-07)
  BUDGET_EXCEEDED: "BUDGET_EXCEEDED",         // budget AI mensile esaurito
  RATE_LIMITED: "RATE_LIMITED",               // troppe richieste AI per il tenant
  IMAGE_INVALID: "IMAGE_INVALID",             // formato immagine non supportato
  IMAGE_TOO_LARGE: "IMAGE_TOO_LARGE",         // > 5MB (limite Claude Vision)
  EXTRACTION_FAILED: "EXTRACTION_FAILED",     // il modello ha rifiutato o troncato
  OUTPUT_INVALID: "OUTPUT_INVALID",           // risposta non valida lo schema
  API_ERROR: "API_ERROR",                     // provider non disponibile / timeout
} as const;

export type BollaOcrErrorCode =
  (typeof BOLLA_OCR_ERROR_CODES)[keyof typeof BOLLA_OCR_ERROR_CODES];

export function getHttpStatusForBollaOcrErrorCode(code: BollaOcrErrorCode): number {
  switch (code) {
    case BOLLA_OCR_ERROR_CODES.CONFIG_MISSING:
      return 503;
    case BOLLA_OCR_ERROR_CODES.AI_CONSENT_REQUIRED:
      return 403;
    case BOLLA_OCR_ERROR_CODES.BUDGET_EXCEEDED:
    case BOLLA_OCR_ERROR_CODES.RATE_LIMITED:
      return 429;
    case BOLLA_OCR_ERROR_CODES.IMAGE_INVALID:
    case BOLLA_OCR_ERROR_CODES.IMAGE_TOO_LARGE:
      return 400;
    case BOLLA_OCR_ERROR_CODES.EXTRACTION_FAILED:
    case BOLLA_OCR_ERROR_CODES.OUTPUT_INVALID:
      return 422;
    case BOLLA_OCR_ERROR_CODES.API_ERROR:
      return 502;
    default:
      return 500;
  }
}

/** Mappa gateway → dominio OCR (i messaggi del provider non passano mai di qui). */
const GATEWAY_TO_BOLLA: Record<AiErrorCode, { code: BollaOcrErrorCode; message: string }> = {
  [AI_ERROR_CODES.AI_DISABLED]: {
    code: BOLLA_OCR_ERROR_CODES.CONFIG_MISSING,
    message: "L'AI non è attiva per questo club: controlla piano e impostazioni AI.",
  },
  [AI_ERROR_CODES.TASK_NOT_ALLOWED]: {
    code: BOLLA_OCR_ERROR_CODES.CONFIG_MISSING,
    message: "L'OCR delle bolle non è disponibile per questo club.",
  },
  [AI_ERROR_CODES.AI_CONSENT_REQUIRED]: {
    code: BOLLA_OCR_ERROR_CODES.AI_CONSENT_REQUIRED,
    message:
      "Per usare l'OCR serve il consenso all'invio delle bolle al provider AI: Impostazioni → AI.",
  },
  [AI_ERROR_CODES.BUDGET_EXCEEDED]: {
    code: BOLLA_OCR_ERROR_CODES.BUDGET_EXCEEDED,
    message: "Budget AI mensile esaurito: riprova il mese prossimo o alza il budget.",
  },
  [AI_ERROR_CODES.RATE_LIMITED]: {
    code: BOLLA_OCR_ERROR_CODES.RATE_LIMITED,
    message: "Troppe richieste OCR ravvicinate: riprova tra un minuto.",
  },
  [AI_ERROR_CODES.INPUT_INVALID]: {
    code: BOLLA_OCR_ERROR_CODES.IMAGE_INVALID,
    message: "Immagine non valida per l'OCR.",
  },
  [AI_ERROR_CODES.PROVIDER_UNAVAILABLE]: {
    code: BOLLA_OCR_ERROR_CODES.API_ERROR,
    message: "Servizio OCR momentaneamente non disponibile: riprova tra poco.",
  },
  [AI_ERROR_CODES.TIMEOUT]: {
    code: BOLLA_OCR_ERROR_CODES.API_ERROR,
    message: "L'OCR ha impiegato troppo tempo: riprova con un'immagine più leggera.",
  },
  [AI_ERROR_CODES.REFUSED]: {
    code: BOLLA_OCR_ERROR_CODES.EXTRACTION_FAILED,
    message: "Il modello ha rifiutato di elaborare questa immagine.",
  },
  [AI_ERROR_CODES.OUTPUT_INVALID]: {
    code: BOLLA_OCR_ERROR_CODES.OUTPUT_INVALID,
    message: "La risposta dell'OCR non è interpretabile: riprova.",
  },
  [AI_ERROR_CODES.OUTPUT_TRUNCATED]: {
    code: BOLLA_OCR_ERROR_CODES.EXTRACTION_FAILED,
    message: "Bolla troppo lunga per una sola estrazione: dividi il documento e riprova.",
  },
};

// --- MIME types accettati ---

const ACCEPTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

// --- API ---

import type { BollaPreview as BollaPreviewT } from "@/modules/core/ai/tasks/inventory-ddt-extract.task";

export type ExtractResult =
  | { ok: true; data: BollaPreviewT; aiRequestId: string }
  | { ok: false; code: BollaOcrErrorCode; message: string; aiRequestId?: string | null };

/**
 * Estrae dati strutturati da una bolla DDT a partire da un'immagine
 * (per i PDF il client rasterizza fino a 5 pagine impilate — vedi ocrClient.ts).
 * Tutto il resto (consenso, budget, log, modello) è affare del gateway.
 */
export async function extractBollaFromImage(args: {
  buffer: Buffer;
  mimeType: string;
  tenantId: string;
  userId: string | null;
  requestId: string;
}): Promise<ExtractResult> {
  if (!ACCEPTED_MIME_TYPES.has(args.mimeType)) {
    return {
      ok: false,
      code: BOLLA_OCR_ERROR_CODES.IMAGE_INVALID,
      message: `Formato immagine non supportato (${args.mimeType}). Usa JPG, PNG, WebP o PDF.`,
    };
  }
  if (args.buffer.byteLength > DDT_MAX_IMAGE_BYTES) {
    return {
      ok: false,
      code: BOLLA_OCR_ERROR_CODES.IMAGE_TOO_LARGE,
      message: `Immagine troppo grande (max ${DDT_MAX_IMAGE_BYTES / (1024 * 1024)}MB).`,
    };
  }

  const result = await aiGateway.run({
    tenantId: args.tenantId,
    userId: args.userId,
    module: "club",
    task: DDT_EXTRACT_TASK_KEY,
    input: { image: { bytes: new Uint8Array(args.buffer), mimeType: args.mimeType } },
    outputSchema: BollaPreviewSchema,
    requestId: args.requestId,
  });

  if (!result.ok) {
    const mapped = GATEWAY_TO_BOLLA[result.code];
    return { ok: false, ...mapped, aiRequestId: result.aiRequestId };
  }

  return { ok: true, data: result.data, aiRequestId: result.aiRequestId };
}
