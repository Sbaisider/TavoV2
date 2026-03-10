import { randomUUID } from "crypto";

const HEADER_REQUEST_ID = "x-request-id";

/**
 * Get or create a request ID for the current request.
 * Use from API route handlers; pass from headers or generate.
 */
export function getOrCreateRequestId(headers: Headers | undefined): string {
  if (headers?.get(HEADER_REQUEST_ID)) {
    return headers.get(HEADER_REQUEST_ID) as string;
  }
  return randomUUID();
}
