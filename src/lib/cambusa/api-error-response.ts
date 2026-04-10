import { NextResponse } from "next/server";
import { jsonErrorStructured } from "@/lib/api-response";
import {
  RESERVATION_STALE_WRITE_CODE,
  LIVE_TABLE_STALE_WRITE_CODE,
} from "@/lib/optimistic-write-codes";
import { getHttpStatusForAppErrorCode } from "@/lib/cambusa/http-status-for-code";

export type ServiceErrorResult = {
  ok: false;
  code: string;
  message: string;
  currentUpdatedAt?: string;
};

/**
 * Costruisce `NextResponse` con envelope `{ ok: false, error: { code, message, details? }, requestId }` e status da `getHttpStatusForAppErrorCode`.
 */
export function nextResponseForServiceError(
  result: ServiceErrorResult,
  requestId: string
): NextResponse {
  const status = getHttpStatusForAppErrorCode(result.code);
  const details =
    result.code === RESERVATION_STALE_WRITE_CODE || result.code === LIVE_TABLE_STALE_WRITE_CODE
      ? { currentUpdatedAt: result.currentUpdatedAt ?? "" }
      : undefined;
  return NextResponse.json(
    jsonErrorStructured(result.code, result.message, requestId, details),
    { status }
  );
}

export function nextResponseForAppErrorCode(
  code: string,
  message: string,
  requestId: string,
  details?: unknown
): NextResponse {
  const status = getHttpStatusForAppErrorCode(code);
  return NextResponse.json(jsonErrorStructured(code, message, requestId, details), { status });
}
