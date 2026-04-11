"use client";

import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import { EventOrderDraftModal, type EventOrderDraftModalProps } from "@/components/orders/EventOrderDraftModal";

type Props = Omit<EventOrderDraftModalProps, "sourceUi">;

/**
 * Modale Serate: stesso componente di Cambusa → Ordini serata, con `from-serata` e `source_ui` impostati dal server.
 */
export function SerataOrderComposerModal(props: Props) {
  return <EventOrderDraftModal {...props} sourceUi={EVENT_ORDER_SOURCE_UI.SERATA_PRENOTAZIONE} />;
}
