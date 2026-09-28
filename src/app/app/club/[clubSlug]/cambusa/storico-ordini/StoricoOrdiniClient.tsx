"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { OrderStatusBadge } from "../ordini-serata/OrdiniSerataReservations";

/**
 * Storico ordini (spec §10.2): consultazione read-only degli ordini di serate
 * chiuse. Nessuna mutazione possibile da qui — il server rifiuta comunque ogni
 * write su serata chiusa con EVENT_NOT_OPEN (guard in event-orders.service).
 */

export type StoricoEventOption = {
  id: string;
  name: string;
  dateLabel: string;
};

export type StoricoOrderRow = {
  id: string;
  status: string;
  tableCode: string;
  guestLabel: string | null;
  uiOriginLabel: string;
  creatorDisplayName: string;
  createdAt: string;
  totalCents: number;
  cancelledReason: string | null;
};

type DetailItem = {
  id: string;
  nameSnapshot: string;
  unitPriceCentsSnapshot: number;
  quantity: number;
  notes: string | null;
};

type DetailState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | {
      phase: "ready";
      items: DetailItem[];
      totalCents: number;
      status: string;
      cancelledReason: string | null;
    };

function formatEuro(cents: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

const cellStyle = { padding: "var(--space-3) var(--space-4)" } as const;

export function StoricoOrdiniClient({
  clubSlug,
  events,
  selectedEventId,
  orders,
}: {
  clubSlug: string;
  events: StoricoEventOption[];
  selectedEventId: string | null;
  orders: StoricoOrderRow[];
}) {
  const router = useRouter();
  // Ordine aperto nel modale dettaglio read-only (null = chiuso).
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailState>({ phase: "loading" });

  const loadDetail = useCallback(
    async (orderId: string) => {
      setDetail({ phase: "loading" });
      try {
        const res = await fetch(`/api/club/${clubSlug}/event-orders/${orderId}`, {
          credentials: "include",
          cache: "no-store",
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok || !json.data?.order) {
          setDetail({ phase: "error", message: json?.error ?? "Errore nel caricamento dell'ordine" });
          return;
        }
        const items = (json.data.items ?? []) as DetailItem[];
        setDetail({
          phase: "ready",
          items,
          totalCents: json.data.order.totalCents ?? 0,
          status: json.data.order.status,
          cancelledReason: json.data.order.cancelledReason ?? null,
        });
      } catch {
        setDetail({ phase: "error", message: "Errore di rete nel caricamento dell'ordine" });
      }
    },
    [clubSlug]
  );

  useEffect(() => {
    if (detailOrderId) void loadDetail(detailOrderId);
  }, [detailOrderId, loadDetail]);

  if (events.length === 0) {
    return (
      <p className={styles.pageDesc}>
        Nessuna serata chiusa ancora. Lo storico si popola quando una serata viene chiusa da{" "}
        <strong>Serate</strong>.
      </p>
    );
  }

  const detailRow = detailOrderId ? orders.find((o) => o.id === detailOrderId) : undefined;

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-3)",
          marginBottom: "var(--space-4)",
          flexWrap: "wrap",
        }}
      >
        <label htmlFor="storico-serata-select" className={styles.pageDesc} style={{ margin: 0 }}>
          Serata
        </label>
        <select
          id="storico-serata-select"
          value={selectedEventId ?? ""}
          onChange={(e) =>
            router.push(
              `/app/club/${clubSlug}/cambusa/storico-ordini?serata=${encodeURIComponent(e.target.value)}`
            )
          }
          style={{
            background: "var(--bg-elev)",
            color: "var(--text)",
            border: "1px solid var(--line)",
            borderRadius: "var(--r-s)",
            padding: "var(--space-2) var(--space-3)",
            fontSize: 14,
            minWidth: 260,
          }}
        >
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.dateLabel} — {e.name}
            </option>
          ))}
        </select>
        <span className={styles.pageDesc} style={{ margin: 0 }}>
          {orders.length === 1 ? "1 ordine" : `${orders.length} ordini`} · sola lettura
        </span>
      </div>

      {orders.length === 0 ? (
        <p className={styles.pageDesc}>Nessun ordine registrato per questa serata.</p>
      ) : (
        <div
          style={{
            border: "1px solid var(--line)",
            borderRadius: "var(--r-m)",
            overflow: "hidden",
          }}
        >
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ background: "var(--bg-elev)", textAlign: "left" }}>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Stato</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Tavolo</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Nome</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Origine UI</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Creato da</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Creato</th>
                <th style={{ ...cellStyle, fontWeight: 600, textAlign: "right" }}>Totale</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr
                  key={o.id}
                  style={{ borderTop: "1px solid var(--line)", cursor: "pointer" }}
                  onClick={() => setDetailOrderId(o.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setDetailOrderId(o.id);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`Apri dettaglio ordine ${o.tableCode}`}
                >
                  <td style={cellStyle}>
                    <OrderStatusBadge status={o.status} />
                  </td>
                  <td style={cellStyle}>{o.tableCode}</td>
                  <td style={cellStyle}>{o.guestLabel ?? "—"}</td>
                  <td style={cellStyle}>{o.uiOriginLabel}</td>
                  <td style={cellStyle}>{o.creatorDisplayName}</td>
                  <td style={{ ...cellStyle, color: "var(--muted)" }}>
                    {new Date(o.createdAt).toLocaleString("it-IT")}
                  </td>
                  <td style={{ ...cellStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                    {formatEuro(o.totalCents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detailOrderId ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Dettaglio ordine"
          style={{
            position: "fixed",
            inset: 0,
            background: "color-mix(in srgb, black 55%, transparent)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 60,
            padding: "var(--space-4)",
          }}
          onClick={() => setDetailOrderId(null)}
        >
          <div
            style={{
              background: "var(--bg)",
              border: "1px solid var(--line)",
              borderRadius: "var(--r-m)",
              width: "min(560px, 100%)",
              maxHeight: "85vh",
              overflow: "auto",
              padding: "var(--space-5)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "var(--space-3)",
                marginBottom: "var(--space-4)",
              }}
            >
              <h3 className={styles.cardTitle} style={{ margin: 0 }}>
                Ordine {detailRow ? `· ${detailRow.tableCode}` : ""}
              </h3>
              {detail.phase === "ready" ? <OrderStatusBadge status={detail.status} /> : null}
            </div>

            {detail.phase === "loading" ? (
              <p className={styles.pageDesc}>Caricamento…</p>
            ) : detail.phase === "error" ? (
              <p className={styles.pageDesc} role="alert">
                {detail.message}
              </p>
            ) : (
              <>
                {detail.items.length === 0 ? (
                  <p className={styles.pageDesc}>Ordine senza righe.</p>
                ) : (
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                    <thead>
                      <tr style={{ textAlign: "left", color: "var(--muted)" }}>
                        <th style={{ padding: "var(--space-2) 0", fontWeight: 600 }}>Prodotto</th>
                        <th style={{ padding: "var(--space-2) 0", fontWeight: 600, textAlign: "right" }}>Qta</th>
                        <th style={{ padding: "var(--space-2) 0", fontWeight: 600, textAlign: "right" }}>Prezzo</th>
                        <th style={{ padding: "var(--space-2) 0", fontWeight: 600, textAlign: "right" }}>Riga</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.items.map((it) => (
                        <tr key={it.id} style={{ borderTop: "1px solid var(--line)" }}>
                          <td style={{ padding: "var(--space-2) 0" }}>
                            {it.nameSnapshot}
                            {it.notes ? (
                              <span style={{ color: "var(--muted)" }}> — {it.notes}</span>
                            ) : null}
                          </td>
                          <td style={{ padding: "var(--space-2) 0", textAlign: "right" }}>{it.quantity}</td>
                          <td style={{ padding: "var(--space-2) 0", textAlign: "right" }}>
                            {formatEuro(it.unitPriceCentsSnapshot)}
                          </td>
                          <td
                            style={{
                              padding: "var(--space-2) 0",
                              textAlign: "right",
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            {formatEuro(it.quantity * it.unitPriceCentsSnapshot)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    borderTop: "1px solid var(--line)",
                    marginTop: "var(--space-3)",
                    paddingTop: "var(--space-3)",
                    fontWeight: 600,
                  }}
                >
                  <span>Totale</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>{formatEuro(detail.totalCents)}</span>
                </div>

                {detail.status === "ANNULLATO" && detail.cancelledReason ? (
                  <p className={styles.pageDesc} style={{ marginTop: "var(--space-3)" }}>
                    Motivo annullamento: {detail.cancelledReason}
                  </p>
                ) : null}
              </>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "var(--space-5)" }}>
              <button type="button" className={styles.btnSecondary} onClick={() => setDetailOrderId(null)}>
                Chiudi
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
