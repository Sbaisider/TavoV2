/**
 * Client wrapper tipato per l'endpoint `POST /api/club/[clubSlug]/warehouse-stock/transfer`.
 * Pattern result-style coerente con `src/lib/orders/composer-client.ts`:
 *   { ok: true, data } | { ok: false, code, message, details? }
 *
 * Usato dal modale Trasferimenti tra zone. Non gestisce optimistic UI / rollback:
 * quello è responsabilità del componente chiamante.
 */

export type TransferStockResult =
  | {
      ok: true;
      data: {
        transferred: number;
        fromZoneId: string;
        toZoneId: string;
        productId: string;
      };
    }
  | {
      ok: false;
      code: string;
      message: string;
      details?: { available?: number } | undefined;
    };

export async function transferStock(
  clubSlug: string,
  args: {
    fromZoneId: string;
    toZoneId: string;
    productId: string;
    quantity: number;
  }
): Promise<TransferStockResult> {
  let res: Response;
  try {
    res = await fetch(`/api/club/${clubSlug}/warehouse-stock/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(args),
    });
  } catch {
    return {
      ok: false,
      code: "NETWORK_ERROR",
      message: "Errore di rete: riprova",
    };
  }

  const json = (await res.json().catch(() => null)) as
    | {
        ok: true;
        data: TransferStockResult extends { ok: true; data: infer D } ? D : never;
      }
    | {
        ok: false;
        error: { code?: string; message?: string; details?: { available?: number } };
      }
    | null;

  if (!res.ok || !json || !json.ok) {
    const code =
      json && !json.ok && typeof json.error?.code === "string" ? json.error.code : "UNKNOWN";
    const message =
      json && !json.ok && typeof json.error?.message === "string"
        ? json.error.message
        : "Errore durante il trasferimento";
    const details =
      json && !json.ok && json.error?.details && typeof json.error.details === "object"
        ? json.error.details
        : undefined;
    return { ok: false, code, message, details };
  }

  return { ok: true, data: json.data };
}
