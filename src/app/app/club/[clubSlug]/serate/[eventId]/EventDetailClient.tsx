"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import serateDash from "@/modules/club/reservations/ui/SerateList.module.css";
import { useIdempotencyKey } from "@/lib/client/use-idempotency-key";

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
  /** TS-0.1: i link di export incassi si mostrano solo ai ruoli FINANCE_READ_ROLES. */
  canReadFinance: boolean;
};

export function EventDetailClient({ event, format, locationName, clubSlug, canManage, canReadFinance }: Props) {
  const router = useRouter();
  const [transitioning, setTransitioning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // H3: dedup transizione. Stessa chiave finché non riesce (re-tap dopo risposta persa
  // non riapplica la transizione); reset al successo.
  const transitionIdem = useIdempotencyKey();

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
    // Timeout: una connessione appesa non deve bloccare il bottone all'infinito.
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(`/api/events/${event.id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": transitionIdem.key() },
        body: JSON.stringify({ status: newStatus }),
        credentials: "same-origin",
        signal: ctrl.signal,
      });
      const data = await res.json();
      if (data.ok) {
        transitionIdem.reset();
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
    } catch (e) {
      setError(
        e instanceof DOMException && e.name === "AbortError"
          ? "Operazione scaduta: controlla la connessione e riprova."
          : "Errore di rete: riprova."
      );
    } finally {
      clearTimeout(timer);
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
              <div className={styles.serataEventInfoMain}>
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
              </div>
              {event.status === "closed" && (
                <p className={`${styles.pageDesc} ${styles.serataClosedNotice}`}>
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
            {/* Export incassi (read-only, ruoli FINANCE_READ_ROLES — TS-0.1).
                Download via Content-Disposition lato server, che applica lo stesso gate. */}
            {canReadFinance && (
              <div className={styles.serataEventActions}>
                <span className={serateDash.cellActions}>
                  <a
                    className={`btn small ${serateDash.actNeutral}`}
                    href={`/api/club/${encodeURIComponent(clubSlug)}/event-payments?eventId=${encodeURIComponent(event.id)}&format=csv`}
                    download
                  >
                    Esporta incassi (CSV)
                  </a>
                  <a
                    className={`btn small ${serateDash.actNeutral}`}
                    href={`/api/club/${encodeURIComponent(clubSlug)}/event-revenue?eventId=${encodeURIComponent(event.id)}&format=csv`}
                    download
                  >
                    Report incassi serata (CSV)
                  </a>
                </span>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
