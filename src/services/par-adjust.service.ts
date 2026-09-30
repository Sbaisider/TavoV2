import "server-only";
/**
 * Aggiustamento standard via AI (TS-2.4 punto 6): dai consumi reali della
 * zona propone nuovi standard tramite il task `inventory.par_adjust` sul
 * gateway. L'AI suggerisce, una persona decide (G-08): la proposta non tocca
 * nulla; l'applicazione passa da setZoneStandards con audit e ai_request_id.
 */
import { sqliteDb } from "@/db";
import * as warehouseZonesRepo from "@/repos/warehouse-zones.repo";
import * as standardsRepo from "@/repos/zone-product-standards.repo";
import { aiGateway } from "@/modules/core/ai/gateway";
import type { AiRunArgs, AiRunResult } from "@/modules/core/ai/gateway";
import {
  PAR_ADJUST_TASK_KEY,
  ParAdjustResultSchema,
  type ParAdjustResult,
} from "@/modules/core/ai/tasks/inventory-par-adjust.task";
import type { AiErrorCode } from "@/modules/core/ai/errors";

export const PAR_ADJUST_ERROR_CODES = {
  ZONE_NOT_FOUND: "ZONE_NOT_FOUND",
  NO_STANDARDS: "NO_STANDARDS",
  INSUFFICIENT_DATA: "INSUFFICIENT_DATA",
  AI_CONSENT_REQUIRED: "AI_CONSENT_REQUIRED",
  BUDGET_EXCEEDED: "BUDGET_EXCEEDED",
  RATE_LIMITED: "RATE_LIMITED",
  AI_UNAVAILABLE: "AI_UNAVAILABLE",
} as const;

export type ParAdjustErrorCode =
  (typeof PAR_ADJUST_ERROR_CODES)[keyof typeof PAR_ADJUST_ERROR_CODES];

export function getHttpStatusForParAdjustErrorCode(code: ParAdjustErrorCode): number {
  switch (code) {
    case PAR_ADJUST_ERROR_CODES.ZONE_NOT_FOUND:
      return 404;
    case PAR_ADJUST_ERROR_CODES.NO_STANDARDS:
    case PAR_ADJUST_ERROR_CODES.INSUFFICIENT_DATA:
      return 409;
    case PAR_ADJUST_ERROR_CODES.AI_CONSENT_REQUIRED:
      return 403;
    case PAR_ADJUST_ERROR_CODES.BUDGET_EXCEEDED:
    case PAR_ADJUST_ERROR_CODES.RATE_LIMITED:
      return 429;
    case PAR_ADJUST_ERROR_CODES.AI_UNAVAILABLE:
      return 502;
    default:
      return 500;
  }
}

/** Mappa dei codici gateway sui codici di dominio (mai i messaggi interni). */
const GATEWAY_TO_PAR_ADJUST: Record<AiErrorCode, { code: ParAdjustErrorCode; message: string }> = {
  AI_DISABLED: { code: "AI_UNAVAILABLE", message: "L'AI non è attiva per questo spazio" },
  TASK_NOT_ALLOWED: { code: "AI_UNAVAILABLE", message: "Funzione AI non disponibile" },
  AI_CONSENT_REQUIRED: {
    code: "AI_CONSENT_REQUIRED",
    message: "Serve il consenso all'invio esterno dei dati: Impostazioni → AI",
  },
  BUDGET_EXCEEDED: { code: "BUDGET_EXCEEDED", message: "Budget AI mensile esaurito" },
  RATE_LIMITED: { code: "RATE_LIMITED", message: "Troppe richieste AI: riprova tra poco" },
  INPUT_INVALID: { code: "AI_UNAVAILABLE", message: "Dati della zona non elaborabili" },
  PROVIDER_UNAVAILABLE: { code: "AI_UNAVAILABLE", message: "Servizio AI non raggiungibile" },
  TIMEOUT: { code: "AI_UNAVAILABLE", message: "Il suggerimento AI ha impiegato troppo: riprova" },
  REFUSED: { code: "AI_UNAVAILABLE", message: "Il modello ha rifiutato la richiesta" },
  OUTPUT_INVALID: { code: "AI_UNAVAILABLE", message: "Risposta AI non valida: riprova" },
  OUTPUT_TRUNCATED: { code: "AI_UNAVAILABLE", message: "Risposta AI troncata: riprova" },
};

type Failure = {
  ok: false;
  code: ParAdjustErrorCode;
  message: string;
  aiRequestId?: string | null;
};

/** Giorni osservati per i consumi e soglia minima di serate con consumo. */
const OBSERVATION_DAYS = 60;
const MIN_DAYS_WITH_CONSUMPTION = 3;

export type ParAdjustSuggestion = {
  result: ParAdjustResult;
  aiRequestId: string;
  periodDays: number;
};

type RunFn = <T>(args: AiRunArgs<T>) => Promise<AiRunResult<T>>;

/**
 * Chiede al gateway una proposta di nuovi standard per la zona.
 * `runFn` è iniettabile per i test (default: aiGateway.run).
 */
export async function suggestZoneStandards(
  tenantId: string,
  args: { zoneId: string; userId: string | null; requestId: string },
  runFn: RunFn = (a) => aiGateway.run(a)
): Promise<{ ok: true; data: ParAdjustSuggestion } | Failure> {
  const zone = await warehouseZonesRepo.getByIdAndTenant(args.zoneId, tenantId);
  if (!zone) {
    return { ok: false, code: PAR_ADJUST_ERROR_CODES.ZONE_NOT_FOUND, message: "Zona non trovata" };
  }
  const standards = await standardsRepo.listByZone(tenantId, args.zoneId);
  const activeStandards = standards.filter((s) => s.productActive);
  if (activeStandards.length === 0) {
    return {
      ok: false,
      code: PAR_ADJUST_ERROR_CODES.NO_STANDARDS,
      message: "La zona non ha standard: impostali prima a mano",
    };
  }

  const since = new Date(Date.now() - OBSERVATION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  // Consumi in uscita dalla zona: ordini serata + scostamenti d'inventario
  // (rotture e omaggi inclusi, errori di carico esclusi), per prodotto e per
  // giorno — il "giorno con consumo" è il proxy della serata.
  const consumptionRows = sqliteDb
    .prepare(
      `SELECT product_id,
              substr(created_at, 1, 10) AS day,
              SUM(quantity) AS out_qty
       FROM stock_movements
       WHERE tenant_id = ?
         AND from_zone_id = ?
         AND created_at >= ?
         AND (
           type = 'ORDER_CONSUMED'
           OR (type = 'ADJUSTMENT' AND reason IN ('INVENTARIO','ROTTURA','OMAGGIO'))
         )
       GROUP BY product_id, day`
    )
    .all(tenantId, args.zoneId, since) as Array<{
    product_id: string;
    day: string;
    out_qty: number;
  }>;

  const daysWithConsumption = new Set(consumptionRows.map((r) => r.day));
  if (daysWithConsumption.size < MIN_DAYS_WITH_CONSUMPTION) {
    return {
      ok: false,
      code: PAR_ADJUST_ERROR_CODES.INSUFFICIENT_DATA,
      message: `Servono almeno ${MIN_DAYS_WITH_CONSUMPTION} serate con consumi registrati (ora: ${daysWithConsumption.size}). Fai qualche inventario e riprova`,
    };
  }

  const statsByProduct = new Map<
    string,
    { totalConsumed: number; daysWithConsumption: number; maxDailyConsumption: number }
  >();
  for (const row of consumptionRows) {
    const s =
      statsByProduct.get(row.product_id) ??
      { totalConsumed: 0, daysWithConsumption: 0, maxDailyConsumption: 0 };
    s.totalConsumed += row.out_qty;
    s.daysWithConsumption += 1;
    s.maxDailyConsumption = Math.max(s.maxDailyConsumption, row.out_qty);
    statsByProduct.set(row.product_id, s);
  }

  const stockRows = sqliteDb
    .prepare(`SELECT product_id, quantity FROM warehouse_stock WHERE tenant_id = ? AND zone_id = ?`)
    .all(tenantId, args.zoneId) as Array<{ product_id: string; quantity: number }>;
  const stockByProduct = new Map(stockRows.map((r) => [r.product_id, r.quantity]));

  const inputPayload = {
    zoneName: zone.name,
    periodDays: OBSERVATION_DAYS,
    products: activeStandards.map((s) => ({
      productId: s.productId,
      productName: `${s.productName}${s.productVolumeLabel ? ` ${s.productVolumeLabel}` : ""}`,
      packSize: s.productPackSize,
      currentStandardQty: s.standardQty,
      currentZoneQty: stockByProduct.get(s.productId) ?? 0,
      totalConsumed: statsByProduct.get(s.productId)?.totalConsumed ?? 0,
      daysWithConsumption: statsByProduct.get(s.productId)?.daysWithConsumption ?? 0,
      maxDailyConsumption: statsByProduct.get(s.productId)?.maxDailyConsumption ?? 0,
    })),
  };

  const result = await runFn({
    tenantId,
    userId: args.userId,
    module: "club",
    task: PAR_ADJUST_TASK_KEY,
    input: { text: JSON.stringify(inputPayload) },
    outputSchema: ParAdjustResultSchema,
    requestId: args.requestId,
  });

  if (!result.ok) {
    const mapped = GATEWAY_TO_PAR_ADJUST[result.code];
    return { ok: false, ...mapped, aiRequestId: result.aiRequestId };
  }

  // Difesa: si tengono solo proposte su prodotti realmente in input.
  const knownIds = new Set(activeStandards.map((s) => s.productId));
  const proposals = result.data.proposals.filter((p) => knownIds.has(p.productId));

  return {
    ok: true,
    data: {
      result: { proposals, summary: result.data.summary },
      aiRequestId: result.aiRequestId,
      periodDays: OBSERVATION_DAYS,
    },
  };
}
