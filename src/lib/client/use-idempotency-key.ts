"use client";

import { useRef, useCallback } from "react";

/**
 * Gestione di un Idempotency-Key per "intento" lato client (H1–H3).
 *
 * Stessa chiave finché l'azione non riesce: un re-click dopo una risposta persa o
 * un retry di rete riusa la chiave → il server riconosce il replay e NON duplica.
 * Dopo il successo si chiama `reset()` e il prossimo intento genera una chiave nuova.
 *
 * NON usare una chiave "semantica" stabile (es. `${eventId}-${status}`): senza TTL
 * bloccherebbe per sempre una seconda azione legittima identica.
 *
 * Uso:
 *   const idem = useIdempotencyKey();
 *   const res = await fetch(url, { headers: { "Idempotency-Key": idem.key() }, ... });
 *   if (res.ok) idem.reset();
 */
export function useIdempotencyKey() {
  const ref = useRef<string | null>(null);

  const key = useCallback((): string => {
    if (!ref.current) ref.current = crypto.randomUUID();
    return ref.current;
  }, []);

  const reset = useCallback((): void => {
    ref.current = null;
  }, []);

  return { key, reset };
}
