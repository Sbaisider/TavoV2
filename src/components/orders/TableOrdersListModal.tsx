"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";
import { postEventOrderDraft } from "@/lib/orders/post-event-order-draft";
import { showSerataClosedOrderToast } from "@/lib/orders/show-serata-closed-order-toast";
import { ORDER_REQUIRES_OPEN_SERATA_MESSAGE } from "@/lib/orders/order-draft-domain";
import { LIVE_CONTEXT_CODES } from "@/lib/live-context-codes";
import { showClubToast } from "@/lib/club-toast";
import { OrderComposerModal } from "./OrderComposerModal";

/**
 * Modale "Ordini del tavolo" — Ondata 2A (2026-06-01).
 *
 * Sostituisce il bottone "Crea ordine" su una prenotazione: ora l'utente vede
 * PRIMA la lista degli ordini esistenti di quel tavolo (anche di altri operatori),
 * poi può aprirne uno per modificarlo/inviarlo o crearne uno nuovo.
 *
 * Comportamento:
 *  - Carica gli ordini al mount via `GET /event-orders?eventId=...&reservationId=...`
 *  - Click su riga → apre `OrderComposerModal` con `autoCloseOnTransition=true`:
 *    dopo Invia/Letto/Terminato/Annulla il composer chiude e torna alla lista.
 *  - Bottone "+ Crea ordine" → POST bozza + apre composer (stesso pattern).
 *  - Chiusura solo via X o backdrop click (la lista è read-only, non c'è rischio
 *    di perdere dati editati).
 *  - Refresh automatico della lista dopo ogni cambio (composer onChange).
 */

type OrderRow = {
  id: string;
  status: "BOZZA" | "INVIATO" | "LETTO" | "TERMINATO" | "ANNULLATO";
  totalCents: number;
  overBudget: boolean;
  overBudgetCents: number;
  createdAt: string;
  creatorDisplayName: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  clubSlug: string;
  eventId: string;
  reservationId: string;
  /** Etichetta tavolo per il titolo (es. "Tavolo 12 · Mario Rossi"). */
  tableLabel: string;
  serataIsOpen: boolean;
  eventLocationId?: string | null;
  /** Refresh esterno (es. badge contatore in EventTavoliSection). */
  onChange?: () => void;
};

const STATUS_STYLE: Record<
  OrderRow["status"],
  { color: string; bg: string; border: string; label: string }
> = {
  BOZZA: {
    label: "Bozza",
    color: "var(--muted)",
    bg: "color-mix(in srgb, var(--surface) 60%, transparent)",
    border: "var(--line)",
  },
  INVIATO: {
    label: "Inviato",
    color: "var(--accent)",
    bg: "color-mix(in srgb, var(--accent) 10%, transparent)",
    border: "color-mix(in srgb, var(--accent) 40%, var(--line))",
  },
  LETTO: {
    label: "Letto",
    color: "#6ad4ff",
    bg: "color-mix(in srgb, #6ad4ff 10%, transparent)",
    border: "color-mix(in srgb, #6ad4ff 40%, var(--line))",
  },
  TERMINATO: {
    label: "Terminato",
    color: "#5ee08b",
    bg: "color-mix(in srgb, #5ee08b 10%, transparent)",
    border: "color-mix(in srgb, #5ee08b 40%, var(--line))",
  },
  ANNULLATO: {
    label: "Annullato",
    color: "#f87171",
    bg: "color-mix(in srgb, #f87171 10%, transparent)",
    border: "color-mix(in srgb, #f87171 40%, var(--line))",
  },
};

function StatusBadge({ status }: { status: OrderRow["status"] }) {
  const s = STATUS_STYLE[status];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "3px 10px",
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        color: s.color,
        background: s.bg,
        border: `1px solid ${s.border}`,
        borderRadius: 999,
      }}
    >
      {s.label}
    </span>
  );
}

function formatEur(cents: number): string {
  return (cents / 100).toLocaleString("it-IT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("it-IT", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function TableOrdersListModal({
  open,
  onClose,
  clubSlug,
  eventId,
  reservationId,
  tableLabel,
  serataIsOpen,
  eventLocationId,
  onChange,
}: Props) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Composer aperto su un orderId specifico (esistente o appena creato).
  const [composerOrderId, setComposerOrderId] = useState<string | null>(null);
  const createInFlightRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/event-orders?eventId=${encodeURIComponent(eventId)}&reservationId=${encodeURIComponent(reservationId)}`,
        { credentials: "include", cache: "no-store" }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok || !Array.isArray(json.data?.orders)) {
        setError("Impossibile caricare gli ordini");
        return;
      }
      type Raw = {
        id: string;
        status: string;
        totalCents: number | null;
        overBudget?: boolean | number | null;
        overBudgetCents?: number | null;
        createdAt: string;
        creatorDisplayName: string;
      };
      const raw = json.data.orders as Raw[];
      const mapped: OrderRow[] = raw.map((o) => ({
        id: o.id,
        status: o.status as OrderRow["status"],
        totalCents: Number(o.totalCents) || 0,
        overBudget: o.overBudget === true || o.overBudget === 1,
        overBudgetCents: Number(o.overBudgetCents) || 0,
        createdAt: o.createdAt,
        creatorDisplayName: o.creatorDisplayName?.trim() || "—",
      }));
      setOrders(mapped);
    } finally {
      setLoading(false);
    }
  }, [open, clubSlug, eventId, reservationId]);

  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);

  // ESC chiude (solo se composer non aperto: quello ha il suo ESC handler).
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && composerOrderId === null) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, composerOrderId, onClose]);

  const handleCreate = useCallback(() => {
    if (!serataIsOpen) {
      showSerataClosedOrderToast();
      return;
    }
    if (createInFlightRef.current) return;
    createInFlightRef.current = true;
    void (async () => {
      try {
        const r = await postEventOrderDraft(
          clubSlug,
          EVENT_ORDER_SOURCE_UI.SERATA_PRENOTAZIONE,
          { eventId, reservationId }
        );
        if (r.ok) {
          setComposerOrderId(r.orderId);
          onChange?.();
          void refresh();
          return;
        }
        if (
          r.code === LIVE_CONTEXT_CODES.EVENT_NOT_OPEN ||
          r.message === ORDER_REQUIRES_OPEN_SERATA_MESSAGE
        ) {
          showSerataClosedOrderToast();
          return;
        }
        showClubToast(r.message, { variant: "warning" });
      } finally {
        createInFlightRef.current = false;
      }
    })();
  }, [serataIsOpen, clubSlug, eventId, reservationId, onChange, refresh]);

  const handleComposerClose = useCallback(() => {
    setComposerOrderId(null);
    void refresh();
  }, [refresh]);

  const handleComposerChange = useCallback(() => {
    onChange?.();
    void refresh();
  }, [onChange, refresh]);

  if (!open || !mounted) return null;

  return createPortal(
    <>
      <div
        role="presentation"
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1000,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          background: "rgba(0, 0, 0, 0.6)",
          backdropFilter: "blur(4px)",
          boxSizing: "border-box",
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ordini del tavolo"
          onClick={(e) => e.stopPropagation()}
          style={{
            width: "100%",
            maxWidth: "min(720px, 100%)",
            maxHeight: "min(90vh, 720px)",
            display: "flex",
            flexDirection: "column",
            background: "var(--bg-elev)",
            border: "1px solid var(--line)",
            borderRadius: 14,
            boxShadow: "0 24px 64px rgba(0,0,0,0.5)",
            overflow: "hidden",
          }}
        >
          <header
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              padding: "16px 20px",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 600 }}>
              Ordini · {tableLabel}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi"
              style={{
                width: 32,
                height: 32,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 18,
                color: "var(--muted)",
                background: "transparent",
                border: "1px solid var(--line)",
                borderRadius: 8,
                cursor: "pointer",
              }}
            >
              ×
            </button>
          </header>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              padding: "16px 20px",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>
                {loading
                  ? "Caricamento…"
                  : orders.length === 0
                    ? "Nessun ordine ancora per questo tavolo."
                    : `${orders.length} ordin${orders.length === 1 ? "e" : "i"}.`}
              </p>
              {serataIsOpen ? (
                <button
                  type="button"
                  onClick={handleCreate}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    height: 36,
                    padding: "0 16px",
                    /* font: inherit per ereditare il font del body Tavò
                       (altrimenti <button> usa il font UI di sistema). */
                    fontFamily: "inherit",
                    fontSize: 13,
                    fontWeight: 600,
                    lineHeight: 1,
                    letterSpacing: 0,
                    /* Pattern outline soft amber Tavò (feedback_buttons_style):
                       valori espliciti rgba per evitare problemi di rendering
                       con color-mix(var(--accent), ...) in alcuni browser. */
                    color: "#f5b921",
                    background: "rgba(245, 185, 33, 0.10)",
                    border: "1px solid rgba(245, 185, 33, 0.35)",
                    borderRadius: 8,
                    cursor: "pointer",
                    transition: "background 0.15s, border-color 0.15s",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "rgba(245, 185, 33, 0.18)";
                    e.currentTarget.style.borderColor = "rgba(245, 185, 33, 0.55)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "rgba(245, 185, 33, 0.10)";
                    e.currentTarget.style.borderColor = "rgba(245, 185, 33, 0.35)";
                  }}
                >
                  + Crea ordine
                </button>
              ) : null}
            </div>

            {error ? (
              <p
                style={{
                  margin: 0,
                  padding: "10px 12px",
                  color: "#f87171",
                  background: "color-mix(in srgb, #f87171 10%, transparent)",
                  border: "1px solid color-mix(in srgb, #f87171 40%, var(--line))",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                {error}
              </p>
            ) : null}

            {orders.length > 0 ? (
              <div
                style={{
                  border: "1px solid var(--line)",
                  borderRadius: 10,
                  overflow: "hidden",
                }}
              >
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
                  <thead>
                    <tr style={{ background: "var(--bg-elev)" }}>
                      <th style={thStyle}>Stato</th>
                      <th style={thStyle}>Orario</th>
                      <th style={{ ...thStyle, textAlign: "right" }}>Totale</th>
                      <th style={thStyle}>Operatore</th>
                      <th style={thStyle} aria-label="Apri" />
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr
                        key={o.id}
                        onClick={() => setComposerOrderId(o.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setComposerOrderId(o.id);
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        aria-label={`Apri ordine ${o.id}`}
                        style={{
                          borderTop: "1px solid var(--line)",
                          cursor: "pointer",
                          // Ordine annullato: dati "oscurati" (non operativo, resta per audit).
                          opacity: o.status === "ANNULLATO" ? 0.4 : 1,
                        }}
                      >
                        <td style={tdStyle}>
                          <StatusBadge status={o.status} />
                        </td>
                        <td style={tdStyle}>{formatTime(o.createdAt)}</td>
                        <td style={{ ...tdStyle, textAlign: "right" }}>
                          <div>€ {formatEur(o.totalCents)}</div>
                          {o.overBudget ? (
                            <div
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: "#f5b921",
                                marginTop: 2,
                                whiteSpace: "nowrap",
                              }}
                              title="Ordine oltre il budget del tavolo: differenza da saldare in cassa"
                            >
                              +€ {formatEur(o.overBudgetCents)} oltre budget
                            </div>
                          ) : null}
                        </td>
                        <td style={tdStyle}>{o.creatorDisplayName}</td>
                        <td style={{ ...tdStyle, textAlign: "right", color: "var(--accent)" }}>
                          Apri →
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <OrderComposerModal
        open={composerOrderId !== null}
        onClose={handleComposerClose}
        onChange={handleComposerChange}
        clubSlug={clubSlug}
        orderId={composerOrderId ?? ""}
        eventLocationId={eventLocationId}
        autoCloseOnTransition={true}
        hideMarkActions={true}
      />
    </>,
    document.body
  );
}

const thStyle: React.CSSProperties = {
  padding: "10px 14px",
  textAlign: "left",
  color: "var(--muted)",
  fontWeight: 500,
  fontSize: 12.5,
  letterSpacing: "0.02em",
  textTransform: "uppercase",
  borderBottom: "1px solid var(--line)",
};

const tdStyle: React.CSSProperties = {
  padding: "12px 14px",
  color: "var(--text)",
  verticalAlign: "middle",
};
