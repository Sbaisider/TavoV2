"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./OrderTypePickerModal.module.css";
import { createWalkinDraft } from "@/lib/orders/composer-client";
import { postEventOrderDraft } from "@/lib/orders/post-event-order-draft";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import { useIdempotencyKey } from "@/lib/client/use-idempotency-key";

export type PickerReservation = {
  id: string;
  tableCode: string;
  guestName: string | null;
  pax: number;
};

export type OrderTypePickerModalProps = {
  open: boolean;
  onClose: () => void;
  /** Quando una scelta porta a una bozza pronta: orderId per l'OrderComposerModal. */
  onCreated: (orderId: string) => void;
  clubSlug: string;
  eventId: string;
  /** Prenotazioni operative (ACTIVE) della serata aperta. Solo queste sono ordinabili. */
  reservations: PickerReservation[];
};

/**
 * Modale "Nuovo ordine": l'utente sceglie tra
 *   - Walk-in (volatile, senza tavolo)
 *   - Una prenotazione operativa della serata
 * Risultato: bozza creata/riusata → onCreated(orderId) → parent apre OrderComposerModal.
 */
export function OrderTypePickerModal({
  open,
  onClose,
  onCreated,
  clubSlug,
  eventId,
  reservations,
}: OrderTypePickerModalProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Stato pending granulare: identifico esattamente quale opzione è in volo
  // ("walkin" o "res:<id>") per dare feedback visivo solo sul bottone cliccato,
  // disabilitare gli altri, e mostrare uno spinner inline. Niente blocker globale.
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  // H1: dedup walk-in. Stessa chiave finché non riesce (re-click dopo risposta persa
  // non duplica la bozza); reset al successo → il walk-in successivo è un nuovo intento.
  const walkinIdem = useIdempotencyKey();

  const submitting = pendingKey !== null;

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPendingKey(null);
    setSearchQuery("");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, submitting, onClose]);

  if (!mounted || !open) return null;

  async function handleWalkin() {
    setError(null);
    setPendingKey("walkin");
    try {
      const res = await createWalkinDraft(clubSlug, eventId, walkinIdem.key());
      if (!res.ok) {
        setError(res.message);
        return;
      }
      walkinIdem.reset();
      onCreated(res.data.orderId);
      onClose();
    } finally {
      setPendingKey(null);
    }
  }

  async function handlePickReservation(reservationId: string) {
    setError(null);
    setPendingKey(`res:${reservationId}`);
    try {
      // Riusa il flusso TABLE-idempotente esistente (from-cambusa sourceUi).
      const res = await postEventOrderDraft(
        clubSlug,
        EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA,
        { eventId, reservationId }
      );
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onCreated(res.orderId);
      onClose();
    } finally {
      setPendingKey(null);
    }
  }

  const q = searchQuery.trim().toLowerCase();
  const filteredReservations = q
    ? reservations.filter(
        (r) =>
          r.tableCode.toLowerCase().includes(q) ||
          (r.guestName ?? "").toLowerCase().includes(q)
      )
    : reservations;

  return createPortal(
    <div
      role="presentation"
      className={styles.backdrop}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Nuovo ordine — scegli destinazione"
        className={styles.modal}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className={styles.head}>
          <h2 className={styles.title}>Nuovo ordine</h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={submitting}
            aria-label="Chiudi"
          >
            ×
          </button>
        </div>

        <div className={styles.body}>
          {/* Card Walk-in: full-width, accent amber soft */}
          <button
            type="button"
            className={styles.walkinCard}
            onClick={() => void handleWalkin()}
            disabled={submitting}
            aria-busy={pendingKey === "walkin"}
          >
            <div className={styles.walkinIcon} aria-hidden>
              {pendingKey === "walkin" ? (
                <span className={styles.spinner} />
              ) : (
                <svg viewBox="0 0 24 24" fill="currentColor" width="28" height="28">
                  <path d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3c1.3 1.5 3.3 2.5 5.5 2.5v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7" />
                </svg>
              )}
            </div>
            <div className={styles.cardText}>
              <div className={styles.cardTitle}>
                {pendingKey === "walkin" ? "Apertura…" : "Walk-in"}
              </div>
              <div className={styles.cardDesc}>
                Ordine volatile senza tavolo (bancone, offerto dalla casa, staff).
              </div>
            </div>
          </button>

          <div className={styles.divider}>
            <span>oppure scegli una prenotazione</span>
          </div>

          {reservations.length === 0 ? (
            <p className={styles.empty}>
              Nessuna prenotazione operativa per questa serata. Crea prima una prenotazione da Serate
              oppure usa Walk-in qui sopra.
            </p>
          ) : (
            <>
              <input
                type="search"
                className={styles.search}
                placeholder="Cerca per tavolo o ospite…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                disabled={submitting}
              />
              <div className={styles.reservationsList}>
                {filteredReservations.length === 0 ? (
                  <p className={styles.empty}>Nessuna prenotazione corrisponde alla ricerca.</p>
                ) : (
                  filteredReservations.map((r) => {
                    const isPending = pendingKey === `res:${r.id}`;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={styles.reservationItem}
                        onClick={() => void handlePickReservation(r.id)}
                        disabled={submitting}
                        aria-busy={isPending}
                      >
                        <div className={styles.reservationMain}>
                          <span className={styles.reservationTable}>
                            {isPending ? (
                              <>
                                <span className={styles.spinnerSm} /> Apertura ordine per tavolo {r.tableCode}…
                              </>
                            ) : (
                              <>Tavolo {r.tableCode}</>
                            )}
                          </span>
                          {!isPending && r.guestName ? (
                            <span className={styles.reservationGuest}>{r.guestName}</span>
                          ) : null}
                        </div>
                        {!isPending && r.pax > 0 ? (
                          <span className={styles.reservationPax}>{r.pax} pax</span>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}

          {error ? <p className={styles.errorText}>{error}</p> : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
