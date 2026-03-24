"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../../club.module.css";

type EventDetail = {
  id: string;
  name: string;
  dateStart: string;
  dateEnd: string;
  status: string;
  visibility: string;
  currency: string;
  formatId?: string | null;
};

type FormatDetail = { id: string; name: string; description?: string | null } | null;

type Props = {
  event: EventDetail;
  format: FormatDetail;
  locationName: string | null;
  clubSlug: string;
  canManage: boolean;
};

export function EventDetailClient({ event, format, locationName, clubSlug, canManage }: Props) {
  const router = useRouter();
  const [transitioning, setTransitioning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleTransition(newStatus: "open" | "closed") {
    setError(null);
    setTransitioning(true);
    try {
      const res = await fetch(`/api/events/${event.id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data.ok) {
        router.refresh();
        return;
      }
      const conflictMessage =
        "Esiste già una serata aperta per questo locale. Chiudi prima la serata attiva per poterne aprire un'altra.";
      const msg =
        res.status === 409 && data?.error?.code === "OPEN_EVENT_CONFLICT"
          ? conflictMessage
          : data?.error?.message ?? data?.error ?? "Errore";
      setError(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setTransitioning(false);
    }
  }

  return (
    <>
      <section aria-labelledby="panoramica-heading">
        <h2 id="panoramica-heading" className={styles.cardTitle} style={{ marginBottom: "var(--space-4)", fontSize: "1.1rem" }}>
          Panoramica
        </h2>
        <div className={styles.card} style={{ maxWidth: "36rem" }}>
          <dl style={{ display: "grid", gap: "var(--space-3)", margin: 0 }}>
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Nome</dt>
              <dd style={{ margin: 0, fontSize: 16 }}>{event.name}</dd>
            </div>
            {format && (
              <div>
                <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Format</dt>
                <dd style={{ margin: 0, color: "var(--muted)" }}>{format.name}{format.description ? ` — ${format.description}` : ""}</dd>
              </div>
            )}
            {locationName && (
              <div>
                <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Sede</dt>
                <dd style={{ margin: 0, color: "var(--muted)" }}>{locationName}</dd>
              </div>
            )}
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Data e ora inizio</dt>
              <dd style={{ margin: 0, color: "var(--muted)" }}>
                {new Date(event.dateStart).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}
              </dd>
            </div>
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Data e ora fine</dt>
              <dd style={{ margin: 0, color: "var(--muted)" }}>
                {new Date(event.dateEnd).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}
              </dd>
            </div>
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Stato</dt>
              <dd style={{ margin: 0 }}>{event.status}</dd>
            </div>
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Visibilità</dt>
              <dd style={{ margin: 0 }}>{event.visibility}</dd>
            </div>
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Valuta</dt>
              <dd style={{ margin: 0 }}>{event.currency}</dd>
            </div>
          </dl>

          {error && (
            <p style={{ color: "var(--error, #ef4444)", fontSize: 14, marginTop: "var(--space-4)" }}>{error}</p>
          )}

          {canManage && (
            <div style={{ marginTop: "var(--space-6)", display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
              {(event.status === "scheduled") && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={transitioning}
                  onClick={() => handleTransition("open")}
                >
                  {transitioning ? "..." : "Apri serata"}
                </button>
              )}
              {event.status === "open" && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={transitioning}
                  onClick={() => handleTransition("closed")}
                >
                  {transitioning ? "..." : "Chiudi serata"}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <p style={{ marginTop: "var(--space-6)", fontSize: 13, color: "var(--muted)" }}>
        Le sezioni Liste PR, Staff e Note saranno disponibili nelle prossime versioni.
      </p>
    </>
  );
}
