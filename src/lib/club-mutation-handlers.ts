/**
 * Task 5.8 — Gestione centralizzata esito mutation club: stale (già con telemetria),
 * errore generico con telemetria, successo applied/no_op.
 */

import type { ApiResultEnvelope } from "@/lib/structured-api-error";
import {
  getGenericMutationErrorMessage,
  tryHandleStaleWriteApiResponse,
} from "@/lib/optimistic-conflict-client";
import {
  recordClubMutationGenericError,
  recordClubMutationSuccess,
  type OptimisticTelemetryContext,
} from "@/lib/optimistic-write-telemetry";

export function clubMutationFailure(
  data: ApiResultEnvelope,
  eventId: string | null | undefined,
  ctx: OptimisticTelemetryContext,
  fallbackMessage: string,
  hint?: Parameters<typeof tryHandleStaleWriteApiResponse>[2]
):
  | { kind: "stale"; message: string }
  | { kind: "error"; message: string } {
  const stale = tryHandleStaleWriteApiResponse(data, eventId, hint ?? { source: ctx.source, routePath: ctx.routePath });
  if (stale.handled) return { kind: "stale", message: stale.userMessage };
  recordClubMutationGenericError(data, ctx);
  return { kind: "error", message: getGenericMutationErrorMessage(data, fallbackMessage) };
}

export function clubMutationSuccessNotify(
  data: ApiResultEnvelope & { data?: unknown },
  ctx: OptimisticTelemetryContext
): void {
  recordClubMutationSuccess(data, ctx);
}
