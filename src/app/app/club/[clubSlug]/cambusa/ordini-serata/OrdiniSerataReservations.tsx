"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import { OrderComposerModal } from "@/components/orders/OrderComposerModal";
import { OrderTypePickerModal, type PickerReservation } from "@/components/orders/OrderTypePickerModal";
import {
  formatEventOrderUiOriginForDisplay,
  isEventOrderSourceUi,
} from "@/lib/orders/order-source";

/**
 * Badge stato ordine con colore diagnostico (Step 18 fix UX, 2026-06-01 — cache bust).
 * Palette coerente con i .status* di OrderComposerModal.module.css:
 *   BOZZA      → grigio neutro
 *   INVIATO    → amber (in transito)
 *   LETTO      → blu (preso in carico)
 *   TERMINATO  → verde (completato)
 *   ANNULLATO  → rosso (cancellato)
 */
const STATUS_STYLE: Record<
  string,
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

export function OrderStatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? {
    label: status,
    color: "var(--muted)",
    bg: "transparent",
    border: "var(--line)",
  };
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

export type OrdiniSerataReservationRow = {
  id: string;
  eventId: string;
  venueTableId: string;
  guestName: string | null;
  pax: number;
  status: string;
  operationalMatter?: "ACTIVE" | "CANCELLED" | "HISTORICAL";
  tableCode: string;
};

export type OrdiniSerataOrderRow = {
  id: string;
  status: string;
  /** Contesto applicativo (Ordini / Serate), da `source_ui`. */
  uiOriginLabel: string;
  /** Nome operatore che ha creato l’ordine (`created_by_user_id`). */
  creatorDisplayName: string;
  tableCode: string;
  guestLabel: string | null;
  createdAt: string;
};

type Props = {
  clubSlug: string;
  eventId: string;
  /** Location della serata: usata dal composer per filtrare le zone disponibili. */
  eventLocationId?: string | null;
  orders: OrdiniSerataOrderRow[];
  reservations: OrdiniSerataReservationRow[];
  /** Allineato allo stato `open` della serata lavorata in questa pagina. */
  serataIsOpen?: boolean;
};

export function OrdiniSerataReservations({
  clubSlug,
  eventId,
  eventLocationId,
  orders: initialOrders,
  reservations,
  serataIsOpen = true,
}: Props) {
  // Lista ordini in state locale: aggiornata via fetch client dopo creazione bozza
  // (picker onCreated) o cambio status (composer onChange). Niente più router.refresh()
  // server-side che ricaricava l'intera pagina.
  const [orders, setOrders] = useState<OrdiniSerataOrderRow[]>(initialOrders);
  // Picker "Nuovo ordine": offre scelta Walk-in vs Prenotazione.
  const [pickerOpen, setPickerOpen] = useState(false);
  // Composer ordine: orderId aperto nel modale OrderComposer (qualunque sia il tipo TABLE/WALKIN).
  const [composerOrderId, setComposerOrderId] = useState<string | null>(null);

  // Prenotazioni operative passate al picker (solo quelle ACTIVE).
  const pickerReservations: PickerReservation[] = reservations
    .filter((r) => r.operationalMatter === "ACTIVE")
    .map((r) => ({
      id: r.id,
      tableCode: r.tableCode,
      guestName: r.guestName,
      pax: r.pax,
    }));

  /**
   * Refresh lista ordini via fetch client-side. Usato dopo:
   *   - Picker onCreated (nuova bozza appena creata) → la riga compare SUBITO senza F5.
   *   - Composer onChange (status cambiato: send/markRead/markDone/cancel).
   *   - Composer chiuso dopo creazione fresca (anche se l'utente non ha fatto altro).
   * Mantiene la mappatura page.tsx (tableCode walkin → "Walk-in", uiOriginLabel formattato).
   */
  const refreshOrders = useCallback(async () => {
    const res = await fetch(
      `/api/club/${clubSlug}/event-orders?eventId=${encodeURIComponent(eventId)}`,
      { credentials: "include", cache: "no-store" }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok || !Array.isArray(json.data?.orders)) return;
    type RawOrderRow = {
      id: string;
      status: string;
      orderType?: "TABLE" | "WALKIN";
      sourceUi: string;
      creatorDisplayName: string;
      venueTableCode: string | null;
      reservationGuestName: string | null;
      createdAt: string;
    };
    const raw = json.data.orders as RawOrderRow[];
    const mapped: OrdiniSerataOrderRow[] = raw.map((o) => ({
      id: o.id,
      status: o.status,
      uiOriginLabel: isEventOrderSourceUi(o.sourceUi)
        ? formatEventOrderUiOriginForDisplay(o.sourceUi)
        : o.sourceUi,
      creatorDisplayName: o.creatorDisplayName.trim() || "—",
      tableCode: o.orderType === "WALKIN" ? "Walk-in" : (o.venueTableCode ?? "—"),
      guestLabel: o.reservationGuestName,
      createdAt: o.createdAt,
    }));
    setOrders(mapped);
  }, [clubSlug, eventId]);

  /**
   * Realtime ordini (D.11): apre lo stream SSE della serata e, sui segnali del
   * dominio `orders` (un altro client ha creato/inviato/letto/terminato/annullato
   * un ordine — anche un cameriere dalla pagina Serate), rifà il fetch della lista.
   * Segnali ravvicinati coalizzati entro 300ms. La riconnessione è quella nativa
   * di EventSource (`retry` dal server). Stesso stream già usato dalla pagina Serate.
   */
  useEffect(() => {
    if (!serataIsOpen) return;
    if (typeof window === "undefined" || typeof EventSource === "undefined") return;

    const url = `/api/club/${encodeURIComponent(clubSlug)}/serata-stream?eventId=${encodeURIComponent(eventId)}`;
    const es = new EventSource(url);

    let pending = false;
    let flushTimer: number | null = null;
    const flush = () => {
      flushTimer = null;
      if (!pending) return;
      pending = false;
      void refreshOrders();
    };

    const scheduleRefresh = () => {
      pending = true;
      if (flushTimer == null) flushTimer = window.setTimeout(flush, 300);
    };

    const onSync = (e: MessageEvent) => {
      try {
        const msg = JSON.parse(String(e.data)) as { eventId?: string; domains?: unknown };
        if (msg?.eventId !== eventId || !Array.isArray(msg.domains)) return;
        if (!msg.domains.includes("orders")) return;
        scheduleRefresh();
      } catch {
        /* payload malformato: ignora */
      }
    };

    // Su ogni (ri)connessione dello stream rifà il fetch: senza watchdog di polling
    // (a differenza della pagina Serate) questo è l'unico modo per recuperare gli
    // eventi `orders` eventualmente persi durante una disconnessione (EventSource
    // riprova dopo `retry`). Sul primo mount è un refetch ridondante ma innocuo.
    const onConnected = () => scheduleRefresh();

    es.addEventListener("sync", onSync);
    es.addEventListener("connected", onConnected);

    return () => {
      if (flushTimer != null) window.clearTimeout(flushTimer);
      es.close();
    };
  }, [clubSlug, eventId, serataIsOpen, refreshOrders]);

  function closeComposer() {
    setComposerOrderId(null);
  }

  return (
    <div style={{ marginTop: "var(--space-6)" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "var(--space-3)",
          marginBottom: "var(--space-3)",
          flexWrap: "wrap",
        }}
      >
        <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", margin: 0 }}>
          Ordini della serata
        </h2>
        {/* Bottone generale "+ Nuovo ordine": apre il picker (Walk-in / Prenotazione). */}
        {serataIsOpen ? (
          <button
            type="button"
            className={`${styles.btnPrimary} ${styles.btnLg}`}
            onClick={() => setPickerOpen(true)}
          >
            + Nuovo ordine
          </button>
        ) : null}
      </div>
      {orders.length === 0 ? (
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-6)" }}>
          Nessun ordine ancora per questa serata. Usa «+ Nuovo ordine» qui sopra per crearne uno.
        </p>
      ) : (
        <div
          style={{
            marginBottom: "var(--space-8)",
            border: "1px solid var(--line)",
            borderRadius: "var(--r-m)",
            overflow: "hidden",
          }}
        >
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "14px",
            }}
          >
            <thead>
              <tr style={{ background: "var(--bg-elev)", textAlign: "left" }}>
                <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>Stato</th>
                <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>Tavolo</th>
                <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>Nome</th>
                <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>Origine UI</th>
                <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>Creato da</th>
                <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>Creato</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr
                  key={o.id}
                  style={{
                    borderTop: "1px solid var(--line)",
                    cursor: "pointer",
                  }}
                  onClick={() => setComposerOrderId(o.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setComposerOrderId(o.id);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`Apri ordine ${o.tableCode}`}
                >
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                    <OrderStatusBadge status={o.status} />
                  </td>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>{o.tableCode}</td>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>{o.guestLabel ?? "—"}</td>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>{o.uiOriginLabel}</td>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>{o.creatorDisplayName}</td>
                  <td style={{ padding: "var(--space-3) var(--space-4)", color: "var(--muted)" }}>
                    {new Date(o.createdAt).toLocaleString("it-IT")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <OrderTypePickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onCreated={(orderId) => {
          setComposerOrderId(orderId);
          // La bozza è appena stata creata server-side: refresh lista così la riga
          // compare immediatamente in tabella anche se l'utente chiude il composer
          // senza inviare/modificare nulla.
          void refreshOrders();
        }}
        clubSlug={clubSlug}
        eventId={eventId}
        reservations={pickerReservations}
      />

      <OrderComposerModal
        open={composerOrderId !== null}
        onClose={closeComposer}
        onChange={() => void refreshOrders()}
        clubSlug={clubSlug}
        orderId={composerOrderId ?? ""}
        eventLocationId={eventLocationId}
      />
    </div>
  );
}
