"use client";

import { EVENT_ORDER_SOURCE_UI, type EventOrderSourceUi } from "@/lib/orders/order-source";

const pathForVariant = (clubSlug: string, sourceUi: EventOrderSourceUi): string => {
  const enc = encodeURIComponent(clubSlug);
  if (sourceUi === EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA) return `/api/club/${enc}/event-orders/from-cambusa`;
  return `/api/club/${enc}/event-orders/from-serata`;
};

export type PostEventOrderDraftResult =
  | { ok: true; orderId: string }
  | { ok: false; message: string; code?: string };

/**
 * POST canonico per creare/riusare bozza ordine (`from-cambusa` | `from-serata`). Stesse regole server per entrambi i path.
 */
export async function postEventOrderDraft(
  clubSlug: string,
  sourceUi: EventOrderSourceUi,
  body: { eventId: string; reservationId: string }
): Promise<PostEventOrderDraftResult> {
  const path = pathForVariant(clubSlug, sourceUi);
  let raw: unknown;
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    raw = await res.json();
  } catch {
    return { ok: false, message: "Errore di rete o server non raggiungibile." };
  }
  const obj = raw as Record<string, unknown> | null;
  if (obj?.ok === true && obj.data && typeof obj.data === "object" && obj.data !== null) {
    const d = obj.data as Record<string, unknown>;
    if (typeof d.orderId === "string" && d.orderId.trim()) {
      return { ok: true, orderId: d.orderId.trim() };
    }
  }
  const err = obj?.error;
  const message =
    typeof err === "object" && err !== null && "message" in err && typeof (err as { message: unknown }).message === "string"
      ? (err as { message: string }).message
      : typeof err === "string"
        ? err
        : "Richiesta non riuscita";
  const code =
    typeof err === "object" && err !== null && "code" in err && typeof (err as { code: unknown }).code === "string"
      ? (err as { code: string }).code
      : undefined;
  return { ok: false, message, code };
}
