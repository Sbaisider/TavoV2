"use client";

import { useEffect, useRef, useState } from "react";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import { postEventOrderDraft } from "@/lib/orders/post-event-order-draft";
import { showSerataClosedOrderToast } from "@/lib/orders/show-serata-closed-order-toast";
import { ORDER_REQUIRES_OPEN_SERATA_MESSAGE } from "@/lib/orders/order-draft-domain";
import { LIVE_CONTEXT_CODES } from "@/lib/live-context-codes";
import { showClubToast } from "@/lib/club-toast";
import { OrderComposerModal } from "@/components/orders/OrderComposerModal";

/**
 * Modale "Crea ordine" da una prenotazione di serata.
 *
 * Flow diretto (decisione 2026-05-18): niente step di conferma "Nuovo ordine".
 * Appena il consumer monta questo componente con `open=true`, parte SUBITO la
 * POST bozza in background, e all'arrivo della response si apre il composer
 * con l'editor completo. L'utente vede solo il composer, non un modale
 * intermedio di "Crea bozza ordine".
 *
 * Pattern identico a Ordini → Ordini serata: stesso editor da entrambe le porte
 * d'ingresso. La differenza è la `sourceUi` (SERATA_PRENOTAZIONE da qui).
 */
type Props = {
  open: boolean;
  onClose: () => void;
  /** Callback per refresh esterno (es. router.refresh()) dopo bozza creata/cambio status. */
  onSuccess?: () => void;
  clubSlug: string;
  eventId: string;
  reservationId: string;
  serataIsOpen: boolean;
  /** Location della serata: filtra le zone nel composer. */
  eventLocationId?: string | null;
};

export function SerataOrderComposerModal({
  open,
  onClose,
  onSuccess,
  clubSlug,
  eventId,
  reservationId,
  serataIsOpen,
  eventLocationId,
}: Props) {
  // orderId della bozza appena creata → apre il composer per l'editor completo.
  const [composerOrderId, setComposerOrderId] = useState<string | null>(null);
  const submitInFlightRef = useRef(false);

  useEffect(() => {
    if (!open) {
      // Reset al chiudere — niente residui per la prossima apertura.
      setComposerOrderId(null);
      submitInFlightRef.current = false;
      return;
    }
    // Serata chiusa → toast + chiudo subito, niente POST.
    if (!serataIsOpen) {
      showSerataClosedOrderToast();
      onClose();
      return;
    }
    // Già in volo o già creata: niente double-fire.
    if (submitInFlightRef.current || composerOrderId !== null) return;

    submitInFlightRef.current = true;
    void (async () => {
      try {
        const r = await postEventOrderDraft(
          clubSlug,
          EVENT_ORDER_SOURCE_UI.SERATA_PRENOTAZIONE,
          { eventId, reservationId }
        );
        if (r.ok) {
          setComposerOrderId(r.orderId);
          onSuccess?.();
          return;
        }
        if (
          r.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
          r.message === ORDER_REQUIRES_OPEN_SERATA_MESSAGE
        ) {
          showSerataClosedOrderToast();
          onClose();
          return;
        }
        // Altri errori → toast warning + chiudo (l'utente può riprovare cliccando "Crea ordine" di nuovo).
        showClubToast(r.message, { variant: "warning" });
        onClose();
      } finally {
        submitInFlightRef.current = false;
      }
    })();
    // Nota: `onClose`/`onSuccess` non sono nelle deps intenzionalmente — sono
    // closure ricreate ad ogni render del consumer e ri-triggerebbero la POST.
    // composerOrderId nemmeno per evitare loop dopo setState.
  }, [open, serataIsOpen, clubSlug, eventId, reservationId]);

  if (!open) return null;

  function handleComposerClose() {
    setComposerOrderId(null);
    onClose();
  }

  // Finché la bozza non è creata, niente da renderizzare (la POST è velocissima ~50-200ms,
  // l'utente non noterà alcun "buco" tra il click "Crea ordine" e l'apertura del composer).
  return (
    <OrderComposerModal
      open={composerOrderId !== null}
      onClose={handleComposerClose}
      onChange={onSuccess}
      clubSlug={clubSlug}
      orderId={composerOrderId ?? ""}
      eventLocationId={eventLocationId}
    />
  );
}
