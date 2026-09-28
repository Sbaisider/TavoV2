"use client";

import styles from "@/modules/club/ui/club.module.css";

export function ApprovedRequestState() {
  return (
    <div
      className={styles.clubInfoNotice}
      style={{ maxWidth: "40rem", padding: "var(--space-4)", borderRadius: "var(--r-m)" }}
    >
      <h2 className={styles.clubInfoNoticeTitle} style={{ marginTop: 0 }}>
        Richiesta approvata
      </h2>
      <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
        La richiesta è stata accettata. Il team Tavò può assegnare un template di piantina al tuo club: a seguito
        dell’assegnazione troverai la piantina operativa nelle sezioni Sedi e Piantine. Non è necessario inviare una
        nuova richiesta da questa pagina.
      </p>
    </div>
  );
}
