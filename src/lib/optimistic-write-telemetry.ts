/**
 * Task 5.8 — Telemetria minima multi-client (stale / no_op / applied / generic_error).
 * Sink sostituibile per test; in dev log strutturato su console.
 * Isomorfo (server + client), senza dipendenze React.
 */

import { parseStructuredApiError, type ApiResultEnvelope } from "@/lib/structured-api-error";

export type OptimisticTelemetryOutcome = "stale" | "no_op" | "applied" | "generic_error";

export type OptimisticEntityType = "reservation" | "live_table";

export type OptimisticTelemetryContext = {
  entityType: OptimisticEntityType;
  source: string;
  routePath: string;
};

export type OptimisticTelemetryEvent = OptimisticTelemetryContext & {
  outcome: OptimisticTelemetryOutcome;
  errorCode?: string;
  ts: string;
};

export type OptimisticTelemetrySink = (event: OptimisticTelemetryEvent) => void;

let customSink: OptimisticTelemetrySink | null = null;

/** Per test o futuro bridge analytics. */
export function setOptimisticWriteTelemetrySink(next: OptimisticTelemetrySink | null): void {
  customSink = next;
}

export function getApiErrorCode(data: ApiResultEnvelope): string | undefined {
  const p = parseStructuredApiError(data.error);
  if (p?.code) return p.code;
  if (typeof data.error === "string" && data.error.trim()) return data.error;
  return undefined;
}

/**
 * `noOp` è presente nel JSON solo per PATCH live (Task 5.8) quando il service ritorna no-op;
 * PATCH reservation non espone no-op distinto → sempre `applied`.
 */
export function inferMutationOutcomeFromSuccessBody(
  data: ApiResultEnvelope & { data?: unknown }
): "applied" | "no_op" {
  if (!data.ok || data.data == null || typeof data.data !== "object") return "applied";
  const d = data.data as Record<string, unknown>;
  return d.noOp === true ? "no_op" : "applied";
}

export function recordOptimisticWriteOutcome(
  outcome: OptimisticTelemetryOutcome,
  ctx: OptimisticTelemetryContext & { errorCode?: string }
): void {
  const event: OptimisticTelemetryEvent = {
    ...ctx,
    outcome,
    errorCode: ctx.errorCode,
    ts: new Date().toISOString(),
  };
  customSink?.(event);
  if (process.env.NODE_ENV === "development") {
    console.debug("[tavo:optimistic:telemetry]", event);
  }
}

export function recordClubMutationSuccess(
  data: ApiResultEnvelope & { data?: unknown },
  ctx: OptimisticTelemetryContext
): void {
  if (!data.ok) return;
  const outcome = inferMutationOutcomeFromSuccessBody(data);
  recordOptimisticWriteOutcome(outcome, ctx);
}

export function recordClubMutationGenericError(
  data: ApiResultEnvelope,
  ctx: OptimisticTelemetryContext,
  fallbackCode?: string
): void {
  recordOptimisticWriteOutcome("generic_error", {
    ...ctx,
    errorCode: getApiErrorCode(data) ?? fallbackCode,
  });
}
