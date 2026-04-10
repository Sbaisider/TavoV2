/** Shape JSON tipico route club `{ ok, data?, error?, requestId? }` (typing condiviso). */
export type ApiResultEnvelope = {
  ok?: boolean;
  data?: unknown;
  error?: unknown;
  requestId?: unknown;
};

export function parseStructuredApiError(
  error: unknown
): { code: string; message: string; details?: unknown } | null {
  if (!error || typeof error !== "object") return null;
  const e = error as Record<string, unknown>;
  if (typeof e.code !== "string" || typeof e.message !== "string") return null;
  return { code: e.code, message: e.message, details: e.details };
}
