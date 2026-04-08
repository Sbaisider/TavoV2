"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../../club.module.css";
import serateDash from "../SerateList.module.css";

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
    const openMsg =
      "Aprire questa serata? Potrai gestire tavoli, prenotazioni e stato live. " +
      "Ricorda che per ogni club può esserci una sola serata aperta.";
    const closeMsg =
      "Chiudere questa serata? Non sarà più possibile aggiungere o modificare prenotazioni " +
      "né aggiornare lo stato live sui tavoli; potrai solo consultare i dati.";
    if (newStatus === "open") {
      if (!window.confirm(openMsg)) return;
    } else {
      if (!window.confirm(closeMsg)) return;
    }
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
      <section
        className={`${styles.serataEventOverview} ${styles.serataEventOverviewHero}`}
        aria-label="Dettaglio serata"
      >
        <div className={styles.serataHeroRow}>
          <h1 className={styles.serataHeroTitle}>{event.name}</h1>

          <div className={styles.serataHeroMetaColumn}>
            <div className={styles.serataEventInfoBlock}>
              <dl className={styles.serataEventMeta}>
                <div className={styles.serataEventInfoItem}>
                  <dt className={styles.serataEventMetaLabel}>Nome</dt>
                  <dd className={styles.serataEventMetaValue}>{event.name}</dd>
                </div>
                {format && (
                  <div className={styles.serataEventInfoItem}>
                    <dt className={styles.serataEventMetaLabel}>Format</dt>
                    <dd className={styles.serataEventMetaValueMuted}>
                      {format.name}
                      {format.description ? ` — ${format.description}` : ""}
                    </dd>
                  </div>
                )}
                {locationName && (
                  <div className={styles.serataEventInfoItem}>
                    <dt className={styles.serataEventMetaLabel}>Sede</dt>
                    <dd className={styles.serataEventMetaValueMuted}>{locationName}</dd>
                  </div>
                )}
                <div className={styles.serataEventInfoItem}>
                  <dt className={styles.serataEventMetaLabel}>Data e ora inizio</dt>
                  <dd className={styles.serataEventMetaValueMuted}>
                    {new Date(event.dateStart).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}
                  </dd>
                </div>
                <div className={styles.serataEventInfoItem}>
                  <dt className={styles.serataEventMetaLabel}>Data e ora fine</dt>
                  <dd className={styles.serataEventMetaValueMuted}>
                    {new Date(event.dateEnd).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}
                  </dd>
                </div>
                <div className={styles.serataEventInfoItem}>
                  <dt className={styles.serataEventMetaLabel}>Stato</dt>
                  <dd className={`${styles.serataEventMetaValue} ${styles.serataEventMetaValueCap}`}>{event.status}</dd>
                </div>
                <div className={styles.serataEventInfoItem}>
                  <dt className={styles.serataEventMetaLabel}>Visibilità</dt>
                  <dd className={styles.serataEventMetaValue}>{event.visibility}</dd>
                </div>
                <div className={styles.serataEventInfoItem}>
                  <dt className={styles.serataEventMetaLabel}>Valuta</dt>
                  <dd className={styles.serataEventMetaValue}>{event.currency}</dd>
                </div>
              </dl>

              {error && (
                <p style={{ color: "var(--error, #ef4444)", fontSize: 14, marginTop: "var(--space-4)" }}>{error}</p>
              )}
              {event.status === "closed" && (
                <p
                  className={styles.pageDesc}
                  style={{
                    marginTop: "var(--space-4)",
                    padding: "var(--space-3)",
                    borderRadius: "var(--r-m)",
                    background: "color-mix(in srgb, var(--muted) 14%, transparent)",
                    border: "1px solid color-mix(in srgb, var(--line) 80%, transparent)",
                  }}
                >
                  <strong>Serata chiusa.</strong> Puoi consultare dati e prenotazioni; non è possibile aggiungere o
                  modificare prenotazioni né lo stato live sui tavoli.
                </p>
              )}
            </div>
          </div>

          <div className={styles.serataHeroCtaColumn}>
            {canManage && (
              <div className={styles.serataEventActions}>
                <span className={serateDash.cellActions}>
                  {event.status === "scheduled" && (
                    <button
                      type="button"
                      className={`btn small ${serateDash.actPrimary}`}
                      disabled={transitioning}
                      onClick={() => handleTransition("open")}
                    >
                      {transitioning ? "..." : "Apri serata"}
                    </button>
                  )}
                  {event.status === "open" && (
                    <button
                      type="button"
                      className={`btn small ${serateDash.actPrimary}`}
                      disabled={transitioning}
                      onClick={() => handleTransition("closed")}
                    >
                      {transitioning ? "..." : "Chiudi serata"}
                    </button>
                  )}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
