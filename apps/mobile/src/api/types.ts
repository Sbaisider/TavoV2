/**
 * Backend API envelope. All responses are JSON with this shape.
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

/**
 * Backend may return error as string or as { code, message, details }.
 */
export type ApiError = {
  ok: false;
  error: string | ApiErrorPayload;
  requestId: string;
};

export type ApiEnvelope<T> = ApiSuccess<T> | ApiError;

export function isApiError<T>(e: ApiEnvelope<T>): e is ApiError {
  return e.ok === false;
}

export function getErrorMessage(e: ApiError): string {
  if (typeof e.error === "string") return e.error;
  return e.error.message;
}

export function getErrorCode(e: ApiError): string {
  if (typeof e.error === "string") return "ERROR";
  return e.error.code;
}
