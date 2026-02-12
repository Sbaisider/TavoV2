// src/services/idempotency.service.ts
/**
 * Persistenza idempotency key: (tenant_id, route, key) -> response.
 * Se key già usata, ritorna la stessa response senza rieseguire.
 */
import { db } from "@/lib/db";
import { idempotencyKeys } from "@/db/schema";
import { eq, and } from "drizzle-orm";

const ROUTE_OCR_COMMIT = "ocr-commit";

export function getOcrCommitRoute(): string {
  return ROUTE_OCR_COMMIT;
}

export type StoredResponse = {
  responseStatus: number;
  responseBody: unknown;
};

/**
 * Ritorna la response memorizzata per (tenantId, route, key), se esiste.
 */
export async function getIdempotentResponse(
  tenantId: string,
  route: string,
  key: string
): Promise<StoredResponse | null> {
  const rows = await db
    .select({
      responseStatus: idempotencyKeys.responseStatus,
      responseBody: idempotencyKeys.responseBody,
    })
    .from(idempotencyKeys)
    .where(
      and(
        eq(idempotencyKeys.tenantId, tenantId),
        eq(idempotencyKeys.route, route),
        eq(idempotencyKeys.key, key)
      )
    )
    .limit(1);

  if (rows.length === 0) return null;
  return {
    responseStatus: rows[0].responseStatus,
    responseBody: rows[0].responseBody as unknown,
  };
}

/**
 * Salva la response per (tenantId, route, key). Idempotente: ON CONFLICT no-op se già presente.
 */
export async function setIdempotentResponse(
  tenantId: string,
  route: string,
  key: string,
  responseStatus: number,
  responseBody: unknown
): Promise<void> {
  await db
    .insert(idempotencyKeys)
    .values({
      tenantId,
      route,
      key,
      responseStatus,
      responseBody: responseBody as object,
    })
    .onConflictDoNothing({
      target: [idempotencyKeys.tenantId, idempotencyKeys.route, idempotencyKeys.key],
    });
}
