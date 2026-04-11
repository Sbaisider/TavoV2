"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBodyScrollLock } from "@/lib/body-scroll-lock";
import { showSerataClosedOrderToast } from "@/lib/orders/show-serata-closed-order-toast";
import clubStyles from "@/app/app/club/club.module.css";
import serateDash from "@/app/app/club/[clubSlug]/serate/SerateList.module.css";
import { ORDER_REQUIRES_OPEN_SERATA_MESSAGE } from "@/lib/orders/order-draft-domain";
import type { EventOrderSourceUi } from "@/lib/orders/order-source";
import { postEventOrderDraft } from "@/lib/orders/post-event-order-draft";
import { LIVE_CONTEXT_CODES } from "@/lib/live-context-codes";

export type EventOrderDraftModalProps = {
  open: boolean;
  onClose: () => void;
  /** Dopo bozza creata/riusata: es. `router.refresh()` in Cambusa. */
  onSuccess?: () => void;
  clubSlug: string;
  eventId: string;
  reservationId: string;
  serataIsOpen: boolean;
  sourceUi: EventOrderSourceUi;
};

type Phase = "idle" | "submitting" | "error";

const BACKDROP_DISMISS_MS = 400;

/**
 * Modale unico per creare/riusare bozza ordine (`from-cambusa` | `from-serata`), stesse regole server.
 * La POST parte solo su azione esplicita (no submit al mount).
 */
export function EventOrderDraftModal({
  open,
  onClose,
  onSuccess,
  clubSlug,
  eventId,
  reservationId,
  serataIsOpen,
  sourceUi,
}: EventOrderDraftModalProps) {
  const [mounted, setMounted] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [backdropSafe, setBackdropSafe] = useState(false);
  const submitInFlightRef = useRef(false);
  const closedSerataGuardRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onSuccessRef = useRef(onSuccess);
  onCloseRef.current = onClose;
  onSuccessRef.current = onSuccess;

  useEffect(() => setMounted(true), []);
  useBodyScrollLock(open && serataIsOpen);

  useEffect(() => {
    if (!open) {
      setBackdropSafe(false);
      return;
    }
    setBackdropSafe(false);
    const t = window.setTimeout(() => setBackdropSafe(true), BACKDROP_DISMISS_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setPhase("idle");
      setErrorMessage(null);
      submitInFlightRef.current = false;
    }
  }, [open]);

  useLayoutEffect(() => {
    if (!open) {
      closedSerataGuardRef.current = false;
      return;
    }
    if (!serataIsOpen && !closedSerataGuardRef.current) {
      closedSerataGuardRef.current = true;
      showSerataClosedOrderToast();
      onCloseRef.current();
    }
  }, [open, serataIsOpen]);

  const runSubmit = useCallback(async () => {
    if (!reservationId.trim() || !serataIsOpen) return;
    if (submitInFlightRef.current) return;
    submitInFlightRef.current = true;
    setErrorMessage(null);
    setPhase("submitting");
    try {
      const r = await postEventOrderDraft(clubSlug, sourceUi, { eventId, reservationId });
      if (r.ok) {
        onSuccessRef.current?.();
        onCloseRef.current();
        return;
      }
      if (r.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN || r.message === ORDER_REQUIRES_OPEN_SERATA_MESSAGE) {
        showSerataClosedOrderToast();
        onCloseRef.current();
        return;
      }
      setErrorMessage(r.message);
      setPhase("error");
    } finally {
      submitInFlightRef.current = false;
    }
  }, [clubSlug, sourceUi, eventId, reservationId, serataIsOpen]);

  if (!mounted || !open || !serataIsOpen) return null;

  const handleBackdropPointerDown = (ev: React.PointerEvent) => {
    if (ev.target !== ev.currentTarget) return;
    if (!backdropSafe) return;
    if (phase === "submitting") return;
    ev.preventDefault();
    onClose();
  };

  return createPortal(
    <div
      role="presentation"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1002,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "var(--space-4)",
        background: "rgba(0, 0, 0, 0.55)",
        boxSizing: "border-box",
        overscrollBehavior: "contain",
      }}
      onPointerDown={handleBackdropPointerDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-order-draft-modal-title"
        className={`${clubStyles.card} ${clubStyles.serataEventDetailCard} ${clubStyles.serataReservationShell} ${clubStyles.serataModalDarkScroll}`}
        style={{
          width: "100%",
          maxWidth: "min(32rem, 100%)",
          maxHeight: "min(88vh, 560px)",
          overflowY: "auto",
          position: "relative",
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "var(--space-3)",
            marginBottom: "var(--space-4)",
            paddingBottom: "var(--space-3)",
            borderBottom: "1px solid color-mix(in srgb, var(--line) 70%, transparent)",
          }}
        >
          <h2 id="event-order-draft-modal-title" className={clubStyles.serataReservationHead} style={{ margin: 0, flex: 1 }}>
            Nuovo ordine
          </h2>
          <button
            type="button"
            className={`btn small ${serateDash.actNeutral}`}
            aria-label="Chiudi"
            disabled={phase === "submitting"}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {phase === "submitting" ? (
          <p className={clubStyles.pageDesc}>Creazione bozza ordine in corso…</p>
        ) : (
          <>
            <p className={clubStyles.pageDesc}>
              Verrà creata una bozza ordine collegata a questa prenotazione (stesso flusso usato da Cambusa). Conferma per
              procedere.
            </p>
            {phase === "error" && errorMessage ? (
              <p className={clubStyles.pageDesc} role="alert" style={{ color: "var(--error, #f87171)" }}>
                {errorMessage}
              </p>
            ) : null}
            <div style={{ marginTop: "var(--space-5)", display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
              {phase === "error" ? (
                <button type="button" className={`btn small ${serateDash.actPrimary}`} onClick={() => void runSubmit()}>
                  Riprova
                </button>
              ) : (
                <button
                  type="button"
                  className={`btn small ${serateDash.actPrimary}`}
                  disabled={!reservationId.trim()}
                  onClick={() => void runSubmit()}
                >
                  Crea bozza ordine
                </button>
              )}
              <button type="button" className={`btn small ${serateDash.actNeutral}`} onClick={onClose}>
                Annulla
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
