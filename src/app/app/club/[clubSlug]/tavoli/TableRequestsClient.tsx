"use client";

import { useEffect, useState } from "react";
import styles from "../../club.module.css";
import { TablesSummaryCard } from "./TablesSummaryCard";

type TableRequest = {
  id: string;
  eventId: string;
  guestName: string | null;
  peopleCount: number;
  requestedZone: string | null;
  prName: string | null;
  expectedArrival: string | null;
  status: string;
  notes: string | null;
};

type Props = {
  clubSlug: string;
  eventId: string;
  canManage: boolean;
  /** Owner, manager, cassa: can update operational status. PR cannot. */
  canUpdateStatus: boolean;
  initialRequests: TableRequest[];
};

export function TableRequestsClient({
  clubSlug,
  eventId,
  canManage,
  canUpdateStatus,
  initialRequests,
}: Props) {
  const [requests, setRequests] = useState<TableRequest[]>(initialRequests);
  const [loading, setLoading] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [peopleCount, setPeopleCount] = useState("");
  const [requestedZone, setRequestedZone] = useState("");
  const [prName, setPrName] = useState("");
  const [expectedArrival, setExpectedArrival] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialRequests.length === 0) {
      // Refresh once on mount to pick up latest state.
      setLoading(true);
      fetch(
        `/api/club/${encodeURIComponent(
          clubSlug
        )}/table-requests?eventId=${encodeURIComponent(eventId)}`,
        { credentials: "same-origin" }
      )
        .then((r) => r.json())
        .then((data) => {
          if (data?.ok && data?.data?.requests) {
            setRequests(data.data.requests);
          }
        })
        .finally(() => setLoading(false));
    }
  }, [clubSlug, eventId, initialRequests.length]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/table-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          eventId,
          guestName: guestName.trim() || null,
          peopleCount: peopleCount.trim()
            ? Math.max(0, parseInt(peopleCount, 10) || 0)
            : 0,
          requestedZone: requestedZone.trim() || null,
          prName: prName.trim() || null,
          expectedArrival: expectedArrival.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (data?.ok && data?.data) {
        setRequests((prev) => [...prev, data.data]);
        setGuestName("");
        setPeopleCount("");
        setRequestedZone("");
        setPrName("");
        setExpectedArrival("");
        setNotes("");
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
      setLoading(false);
    }
  }

  async function updateStatus(id: string, status: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(
        `/api/club/${encodeURIComponent(
          clubSlug
        )}/table-requests/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ status }),
        }
      );
      const data = await res.json();
      if (data?.ok && data?.data) {
        setRequests((prev) => prev.map((r) => (r.id === id ? data.data : r)));
        return;
      }
      const err = data?.error;
      const msg =
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore durante l'aggiornamento";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.sectionStack}>
      <TablesSummaryCard clubSlug={clubSlug} />
      <section>
        <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
          Richieste tavolo
        </h2>
        {loading && (
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-2)" }}>
            Caricamento…
          </p>
        )}
        {requests.length === 0 && !loading ? (
          <p className={styles.pageDesc}>Nessuna richiesta tavolo per questa serata.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {requests.map((r) => (
              <li
                key={r.id}
                style={{
                  padding: "var(--space-2) var(--space-3)",
                  background: "var(--surface)",
                  borderRadius: "var(--r-m)",
                  marginBottom: "var(--space-2)",
                  fontSize: 14,
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div>
                  <strong>{r.guestName || "Ospite senza nome"}</strong>
                  {r.peopleCount > 0 ? ` (${r.peopleCount} pax)` : ""}
                  {r.requestedZone && (
                    <span style={{ marginLeft: "var(--space-2)", color: "var(--muted)" }}>
                      Zona: {r.requestedZone}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                  {r.prName && (
                    <span className="badge small" style={{ background: "var(--surface-strong)" }}>
                      PR: {r.prName}
                    </span>
                  )}
                  {r.expectedArrival && (
                    <span className="badge small" style={{ background: "var(--surface-strong)" }}>
                      Arrivo: {r.expectedArrival}
                    </span>
                  )}
                  <span
                    className="badge small"
                    style={{ background: "var(--surface-strong)", textTransform: "capitalize" }}
                  >
                    {r.status.toLowerCase()}
                  </span>
                </div>
                {r.notes && (
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>Note: {r.notes}</div>
                )}
                {canUpdateStatus && (
                  <div
                    style={{
                      display: "flex",
                      gap: "var(--space-2)",
                      marginTop: "var(--space-2)",
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => updateStatus(r.id, "CONFIRMED")}
                    >
                      Conferma
                    </button>
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => updateStatus(r.id, "ARRIVED")}
                    >
                      Arrivato
                    </button>
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => updateStatus(r.id, "NO_SHOW")}
                    >
                      No-show
                    </button>
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => updateStatus(r.id, "CANCELLED")}
                    >
                      Annulla
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManage && (
        <section style={{ marginTop: "var(--space-6)" }}>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Nuova richiesta tavolo
          </h2>
          <form
            onSubmit={handleCreate}
            className={styles.formStack}
            style={{ maxWidth: "24rem" }}
          >
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="req-guest">
                Ospite
              </label>
              <input
                id="req-guest"
                type="text"
                className={styles.fieldInput}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Nome ospite"
                required
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="req-pax">
                Pax
              </label>
              <input
                id="req-pax"
                type="number"
                min={0}
                className={styles.fieldInput}
                value={peopleCount}
                onChange={(e) => setPeopleCount(e.target.value)}
                placeholder="0"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="req-zone">
                Zona richiesta (opzionale)
              </label>
              <input
                id="req-zone"
                type="text"
                className={styles.fieldInput}
                value={requestedZone}
                onChange={(e) => setRequestedZone(e.target.value)}
                placeholder="Es. privè, pista, balconata…"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="req-pr">
                PR (opzionale)
              </label>
              <input
                id="req-pr"
                type="text"
                className={styles.fieldInput}
                value={prName}
                onChange={(e) => setPrName(e.target.value)}
                placeholder="Nome PR"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="req-arrival">
                Orario previsto (opzionale)
              </label>
              <input
                id="req-arrival"
                type="text"
                className={styles.fieldInput}
                value={expectedArrival}
                onChange={(e) => setExpectedArrival(e.target.value)}
                placeholder="Es. 23:30"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="req-notes">
                Note (opzionale)
              </label>
              <input
                id="req-notes"
                type="text"
                className={styles.fieldInput}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note interne per il team"
              />
            </div>
            {error && (
              <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{error}</p>
            )}
            <button type="submit" className="btn primary" disabled={loading}>
              {loading ? "Salvataggio…" : "Crea richiesta"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

