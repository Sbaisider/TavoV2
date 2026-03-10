/**
 * Standard API response shape: { ok, data | error, requestId }
 * All API routes must return JSON in this form.
 */
export type ApiSuccess<T> = {
  ok: true;
  data: T;
  requestId: string;
};

export type ApiErrorPayload = {
  code: string;
  message: string;
  details?: unknown;
};

export type ApiError = {
  ok: false;
  error: string | ApiErrorPayload;
  requestId: string;
};

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

export function jsonSuccess<T>(data: T, requestId: string): ApiSuccess<T> {
  return { ok: true, data, requestId };
}

export function jsonError(error: string, requestId: string): ApiError {
  return { ok: false, error, requestId };
}

export function jsonErrorStructured(
  code: string,
  message: string,
  requestId: string,
  details?: unknown
): ApiError {
  return { ok: false, error: { code, message, details }, requestId };
}
