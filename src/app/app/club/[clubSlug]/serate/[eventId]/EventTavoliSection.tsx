"use client";

import { useState } from "react";
import styles from "../../../club.module.css";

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
  eventId: string;
  initialReservations: Reservation[];
  tables: Table[];
  canManage: boolean;
};

export function EventTavoliSection({
  clubSlug,
  eventId,
  initialReservations,
  tables,
  canManage,
}: Props) {
  const [reservations, setReservations] = useState<Reservation[]>(initialReservations);
  const [guestName, setGuestName] = useState("");
  const [pax, setPax] = useState("");
  const [notes, setNotes] = useState("");
  const [venueTableId, setVenueTableId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!venueTableId.trim()) return;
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
    <section aria-labelledby="tavoli-heading" style={{ marginTop: "var(--space-8)" }}>
      <h2 id="tavoli-heading" className={styles.cardTitle} style={{ marginBottom: "var(--space-4)", fontSize: "1.1rem" }}>
        Tavoli e prenotazioni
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

      {canManage && tables.length > 0 && (
        <div style={{ marginTop: "var(--space-6)" }}>
          <h3 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)", fontSize: "1rem" }}>
            Nuova prenotazione
          </h3>
          <form onSubmit={handleCreate} className={styles.formStack} style={{ maxWidth: "24rem" }}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="event-tavoli-table">
                Tavolo
              </label>
              <select
                id="event-tavoli-table"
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
              <label className={styles.fieldLabel} htmlFor="event-tavoli-guest">
                Ospite
              </label>
              <input
                id="event-tavoli-guest"
                type="text"
                className={styles.fieldInput}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Nome ospite"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="event-tavoli-pax">
                Pax
              </label>
              <input
                id="event-tavoli-pax"
                type="number"
                min={0}
                className={styles.fieldInput}
                value={pax}
                onChange={(e) => setPax(e.target.value)}
                placeholder="0"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="event-tavoli-notes">
                Note
              </label>
              <input
                id="event-tavoli-notes"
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
        </div>
      )}
    </section>
  );
}
