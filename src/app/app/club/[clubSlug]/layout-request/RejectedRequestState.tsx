"use client";

import styles from "@/modules/club/ui/club.module.css";

type Props = {
  note?: string;
  canResubmit: boolean;
};

export function RejectedRequestState({ note, canResubmit }: Props) {
  return (
    <div className={styles.sectionStack} style={{ maxWidth: "40rem" }}>
      <div
        className={styles.clubInfoNotice}
        style={{ padding: "var(--space-4)", borderRadius: "var(--r-m)" }}
      >
        <h2 className={styles.clubInfoNoticeTitle} style={{ marginTop: 0 }}>
          Richiesta non approvata
        </h2>
        <p className={styles.pageDesc} style={{ marginBottom: note ? "var(--space-3)" : 0 }}>
          Al momento la richiesta non è stata accettata. Puoi consultare il motivo qui sotto e, se applicabile, inviare
          una nuova richiesta con informazioni aggiornate.
        </p>
        {note ? (
          <div
            style={{
              padding: "var(--space-3)",
              borderRadius: "var(--r-m)",
              background: "var(--surface)",
              border: "1px solid var(--line)",
            }}
          >
            <p className={styles.pageDesc} style={{ margin: 0, fontWeight: 600 }}>
              Motivo
            </p>
            <p className={styles.pageDesc} style={{ marginTop: "var(--space-2)", marginBottom: 0, whiteSpace: "pre-wrap" }}>
              {note}
            </p>
          </div>
        ) : null}
      </div>
      {canResubmit ? (
        <a href="#floorplan-request-form" className="btn primary" style={{ display: "inline-block" }}>
          Invia nuova richiesta
        </a>
      ) : (
        <p className={styles.pageDesc} style={{ color: "var(--muted)", margin: 0 }}>
          Solo owner o manager del club possono inviare una nuova richiesta.
        </p>
      )}
    </div>
  );
}
