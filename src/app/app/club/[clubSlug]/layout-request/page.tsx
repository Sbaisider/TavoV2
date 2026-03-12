"use client";

import { useState } from "react";
import styles from "../../club.module.css";

const REQUEST_TYPES = [
  { value: "private-room", label: "Solo sala privata" },
  { value: "full-venue", label: "Locale completo" },
  { value: "update-layout", label: "Aggiornamento piantina esistente" },
] as const;

const SUBMISSION_MODES = [
  { value: "on-site", label: "Sopralluogo in sede" },
  { value: "remote", label: "Materiale remoto" },
] as const;

export default function LayoutRequestPage() {
  const [venueName, setVenueName] = useState("");
  const [city, setCity] = useState("");
  const [requestType, setRequestType] = useState("");
  const [submissionMode, setSubmissionMode] = useState("");
  const [notes, setNotes] = useState("");

  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Richiedi la piantina</h1>
      <p className={styles.pageDesc}>
        Questa richiesta è disponibile solo per locali già affiliati a Tavò. Compila i campi sotto per richiedere la piantina del privé o del locale completo. Dopo l&apos;invio, il team Tavò valuterà la richiesta e ti contatterà.
      </p>
      <div className={styles.sectionStack}>
        <div className={`panel ${styles.card}`} style={{ maxWidth: "32rem" }}>
          <form className={styles.formStack} onSubmit={(e) => e.preventDefault()}>
            <div className={styles.field}>
              <label htmlFor="venueName" className={styles.fieldLabel}>
                Nome locale
              </label>
              <input
                id="venueName"
                type="text"
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                className={styles.fieldInput}
                placeholder="Es. Club Example"
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="city" className={styles.fieldLabel}>
                Città
              </label>
              <input
                id="city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={styles.fieldInput}
                placeholder="Es. Milano"
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="requestType" className={styles.fieldLabel}>
                Tipo di richiesta
              </label>
              <select
                id="requestType"
                value={requestType}
                onChange={(e) => setRequestType(e.target.value)}
                className={styles.fieldSelect}
              >
                <option value="">Seleziona...</option>
                {REQUEST_TYPES.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="submissionMode" className={styles.fieldLabel}>
                Modalità di invio
              </label>
              <select
                id="submissionMode"
                value={submissionMode}
                onChange={(e) => setSubmissionMode(e.target.value)}
                className={styles.fieldSelect}
              >
                <option value="">Seleziona...</option>
                {SUBMISSION_MODES.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="notes" className={styles.fieldLabel}>
                Note (opzionale)
              </label>
              <textarea
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={styles.fieldTextarea}
                placeholder="Indicazioni aggiuntive per il team Tavò..."
              />
            </div>
            <div style={{ marginTop: "var(--space-2)" }}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled
                aria-disabled="true"
                title="L'invio sarà attivo a breve."
                style={{ opacity: 0.8, cursor: "not-allowed" }}
              >
                Invia richiesta
              </button>
              <p className={styles.formNote}>
                L&apos;invio della richiesta sarà attivato a breve. Il form è pronto per l&apos;integrazione.
              </p>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
