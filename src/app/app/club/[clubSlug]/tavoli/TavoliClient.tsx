"use client";

import { useState } from "react";
import Link from "next/link";
import styles from "../../club.module.css";
import { LiveFloorplanView, type LiveRow } from "@/components/floor-plan/LiveFloorplanView";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable } from "@/db/schema";

type Reservation = {
  id: string;
  eventId: string;
  venueTableId: string;
  guestName: string | null;
  pax: number;
  status: string;
  notes: string | null;
};

type Table = {
  id: string;
  code: string;
  name: string | null;
  capacity: number | null;
};

type Props = {
  clubSlug: string;
  noActiveEvent: boolean;
  capabilityState:
    | "NO_FLOORPLAN_NO_REQUEST"
    | "NO_FLOORPLAN_PENDING"
    | "NO_FLOORPLAN_APPROVED_WAITING_LAYOUT"
    | "NO_FLOORPLAN_REJECTED"
    | "FLOORPLAN_EXISTS";
  eventId: string | null;
  initialReservations: Reservation[];
  tables: Table[];
  canManage: boolean;
  canEditLive: boolean;
  floorplan: { id: string; width: number; height: number } | null;
  floorplanObjects: FloorplanObject[];
  floorplanTables: VenueTable[];
  initialLiveRows: LiveRow[];
};

export function TavoliClient({
  clubSlug,
  noActiveEvent,
  capabilityState,
  eventId,
  initialReservations,
  tables,
  canManage,
  canEditLive,
  floorplan,
  floorplanObjects,
  floorplanTables,
  initialLiveRows,
}: Props) {
  const [reservations, setReservations] = useState<Reservation[]>(initialReservations);
  const [liveRows, setLiveRows] = useState<LiveRow[]>(initialLiveRows);
  const [guestName, setGuestName] = useState("");
  const [pax, setPax] = useState("");
  const [notes, setNotes] = useState("");
  const [venueTableId, setVenueTableId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLiveUpdated = (row: LiveRow) => {
    setLiveRows((prev) => {
      const idx = prev.findIndex((r) => r.venueTableId === row.venueTableId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = row;
        return next;
      }
      return [...prev, row];
    });
  };

  const isGated =
    capabilityState === "NO_FLOORPLAN_NO_REQUEST" ||
    capabilityState === "NO_FLOORPLAN_PENDING" ||
    capabilityState === "NO_FLOORPLAN_APPROVED_WAITING_LAYOUT" ||
    capabilityState === "NO_FLOORPLAN_REJECTED";

  if (isGated) {
    let title = "Piantina necessaria per usare Tavoli";
    let description =
      "Questo club non ha ancora una piantina configurata. Richiedi la configurazione per attivare la gestione tavoli.";
    let showRequestCta = true;

    if (capabilityState === "NO_FLOORPLAN_PENDING") {
      title = "Richiesta piantina in revisione";
      description =
        "La richiesta di piantina è stata inviata. Il team Tavò la sta esaminando e preparerà il layout.";
      showRequestCta = false;
    } else if (capabilityState === "NO_FLOORPLAN_APPROVED_WAITING_LAYOUT") {
      title = "Piantina approvata, in preparazione";
      description =
        "La richiesta è stata approvata. Il team Tavò sta preparando e caricando la piantina per il locale.";
      showRequestCta = false;
    } else if (capabilityState === "NO_FLOORPLAN_REJECTED") {
      title = "Richiesta piantina rifiutata";
      description =
        "La richiesta di piantina è stata rifiutata. Contatta il supporto Tavò per maggiori dettagli o ulteriori passi.";
      showRequestCta = false;
    }

    return (
      <div className={styles.card} style={{ maxWidth: "32rem" }}>
        <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-2)" }}>
          {title}
        </h2>
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-4)" }}>
          {description}
        </p>
        {showRequestCta && (
          <Link href={`/app/club/${clubSlug}/layout-request`} className="btn primary">
            Richiedi piantina
          </Link>
        )}
      </div>
    );
  }

  if (noActiveEvent) {
    return (
      <div className={styles.card} style={{ maxWidth: "32rem" }}>
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-2)" }}>
          Nessuna serata aperta.
        </p>
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-4)", color: "var(--muted)" }}>
          Le operazioni live (tavoli, prenotazioni) sono disponibili solo quando una serata è aperta. Apri una serata dalla sezione Serate per operare.
        </p>
        <Link href={`/app/club/${clubSlug}/serate`} className="btn primary">
          Vai a Serate
        </Link>
      </div>
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!eventId || !venueTableId.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueTableId: venueTableId.trim(),
          guestName: guestName.trim() || null,
          pax: pax.trim() ? Math.max(0, parseInt(pax, 10) || 0) : 0,
          notes: notes.trim() || null,
          eventId,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok && data?.data) {
        setReservations((prev) => [...prev, data.data]);
        setGuestName("");
        setPax("");
        setNotes("");
        setVenueTableId("");
        return;
      }
      const err = data?.error;
      const msg =
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore durante la creazione";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.sectionStack}>
      {eventId && floorplan && floorplanTables.length > 0 && (
        <section>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Mappa live
          </h2>
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
            Stato tavoli per la serata aperta. Clicca un tavolo per aggiornare stato e dettagli.
          </p>
          <LiveFloorplanView
            clubSlug={clubSlug}
            eventId={eventId}
            floorplan={floorplan}
            objects={floorplanObjects}
            tables={floorplanTables}
            liveRows={liveRows}
            canEditLive={canEditLive}
            onLiveUpdated={handleLiveUpdated}
          />
        </section>
      )}

      {eventId && (!floorplan || floorplanTables.length === 0) && (
        <section>
          <div className={styles.card} style={{ padding: "var(--space-4)" }}>
            <p className={styles.pageDesc}>
              Nessuna piantina disponibile per la sede di questa serata, oppure nessun tavolo sulla piantina. La mappa live non è disponibile.
            </p>
          </div>
        </section>
      )}

      <section>
        <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
          Prenotazioni
        </h2>
        {reservations.length === 0 ? (
          <p className={styles.pageDesc}>Nessuna prenotazione per questa serata.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {reservations.map((r) => (
              <li
                key={r.id}
                style={{
                  padding: "var(--space-2) var(--space-3)",
                  background: "var(--surface)",
                  borderRadius: "var(--r-m)",
                  marginBottom: "var(--space-2)",
                  fontSize: 14,
                }}
              >
                Tavolo {tables.find((t) => t.id === r.venueTableId)?.code ?? r.venueTableId}
                {r.guestName ? ` — ${r.guestName}` : ""}
                {r.pax > 0 ? ` (${r.pax} pax)` : ""}
                <span style={{ color: "var(--muted)", marginLeft: "var(--space-2)" }}>
                  {r.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManage && eventId && tables.length > 0 && (
        <section style={{ marginTop: "var(--space-6)" }}>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Nuova prenotazione
          </h2>
          <form onSubmit={handleCreate} className={styles.formStack} style={{ maxWidth: "24rem" }}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-table">
                Tavolo
              </label>
              <select
                id="tavoli-table"
                className={styles.fieldSelect}
                value={venueTableId}
                onChange={(e) => setVenueTableId(e.target.value)}
                required
              >
                <option value="">Seleziona tavolo</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code}
                    {t.name ? ` — ${t.name}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-guest">
                Ospite
              </label>
              <input
                id="tavoli-guest"
                type="text"
                className={styles.fieldInput}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Nome ospite"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-pax">
                Pax
              </label>
              <input
                id="tavoli-pax"
                type="number"
                min={0}
                className={styles.fieldInput}
                value={pax}
                onChange={(e) => setPax(e.target.value)}
                placeholder="0"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-notes">
                Note
              </label>
              <input
                id="tavoli-notes"
                type="text"
                className={styles.fieldInput}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note"
              />
            </div>
            {error && (
              <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{error}</p>
            )}
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? "Salvataggio…" : "Crea prenotazione"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
