"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "../../../club.module.css";
import { EventOrderDraftModal } from "@/components/orders/EventOrderDraftModal";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";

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
  eventLabel: string;
  orders: OrdiniSerataOrderRow[];
  reservations: OrdiniSerataReservationRow[];
  /** Allineato allo stato `open` della serata lavorata in questa pagina. */
  serataIsOpen?: boolean;
};

function statusLabel(status: string): string {
  if (status === "RESERVED") return "Prenotato";
  if (status === "SEATED") return "Arrivato";
  if (status === "FREE") return "Libero";
  return status;
}

export function OrdiniSerataReservations({
  clubSlug,
  eventId,
  eventLabel,
  orders,
  reservations,
  serataIsOpen = true,
}: Props) {
  const router = useRouter();
  const [draftReservationId, setDraftReservationId] = useState<string | null>(null);
  const operativi = reservations.filter((r) => r.operationalMatter === "ACTIVE");

  return (
    <div style={{ marginTop: "var(--space-6)" }}>
      <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-3)" }}>
        Ordini della serata
      </h2>
      <p className={styles.pageDesc} style={{ marginBottom: "var(--space-4)" }}>
        Elenco unico di tutti gli ordini della serata aperta. <strong>Origine UI</strong> indica il contesto (Ordini
        o Serate); <strong>Creato da</strong> è l&apos;utente autenticato che ha creato la bozza. Valori imposti dal
        sistema, non dall&apos;operatore.
      </p>
      {orders.length === 0 ? (
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-6)" }}>
          Nessun ordine ancora per questa serata. Usa «Crea ordine» su una prenotazione qui sotto o da Serate.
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
                <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>Ospite</th>
                <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>Origine UI</th>
                <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>Creato da</th>
                <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>Creato</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} style={{ borderTop: "1px solid var(--line)" }}>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>{o.status}</td>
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

      <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-3)" }}>
        Prenotazioni — {eventLabel}
      </h2>
      {reservations.length === 0 ? (
        <p className={styles.pageDesc}>
          Nessuna prenotazione per questa serata. Gli ordini si creano solo su prenotazioni esistenti: crea prima una
          prenotazione da <Link href={`/app/club/${encodeURIComponent(clubSlug)}/serate`}>Serate</Link>.
        </p>
      ) : (
        <>
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-4)" }}>
            Per creare un ordine scegli la prenotazione: tavolo e cliente sono quelli della prenotazione (nessun ordine
            su tavolo “generico”).
          </p>
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-3)",
            }}
          >
            {reservations.map((r) => {
              // «Crea ordine» visibile SOLO a serata aperta. A serata chiusa
              // il bottone scompare del tutto, non resta in stato disabled.
              const canOrder = r.operationalMatter === "ACTIVE" && serataIsOpen;
              return (
                <li
                  key={r.id}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "var(--space-3)",
                    padding: "var(--space-4)",
                    border: "1px solid var(--line)",
                    borderRadius: "var(--r-m)",
                    background: "var(--bg-elev)",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      Tavolo {r.tableCode}
                      {r.guestName ? (
                        <>
                          {" "}
                          · <span style={{ fontWeight: 500 }}>{r.guestName}</span>
                        </>
                      ) : null}
                      {r.pax > 0 ? (
                        <>
                          {" "}
                          · {r.pax} pax
                        </>
                      ) : null}
                    </div>
                    <div className={styles.pageDesc} style={{ fontSize: "13px", marginTop: "var(--space-1)" }}>
                      Stato: {statusLabel(r.status)}
                      {!canOrder && r.operationalMatter ? ` · ${r.operationalMatter}` : null}
                    </div>
                  </div>
                  {canOrder ? (
                    <button
                      type="button"
                      className={styles.orderCtaButton}
                      onClick={() => setDraftReservationId(r.id)}
                    >
                      Crea ordine
                    </button>
                  ) : (
                    <span className={styles.pageDesc} style={{ fontSize: "13px" }}>
                      Ordine non disponibile su questa prenotazione
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {operativi.length === 0 && reservations.length > 0 ? (
            <p className={styles.pageDesc} style={{ marginTop: "var(--space-4)", color: "var(--muted)" }}>
              Nessuna prenotazione operativa attiva: non è possibile creare ordini finché non ci sono prenotazioni valide
              per la serata.
            </p>
          ) : null}
        </>
      )}

      <EventOrderDraftModal
        open={draftReservationId !== null}
        onClose={() => setDraftReservationId(null)}
        onSuccess={() => router.refresh()}
        clubSlug={clubSlug}
        eventId={eventId}
        reservationId={draftReservationId ?? ""}
        serataIsOpen={serataIsOpen}
        sourceUi={EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA}
      />
    </div>
  );
}
