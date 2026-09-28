"use client";

import styles from "@/modules/club/ui/club.module.css";

type Props = {
  createdAt: string;
};

function formatCreatedAt(iso: string): string {
  try {
    return new Date(iso).toLocaleString("it-IT", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export function PendingRequestState({ createdAt }: Props) {
  return (
    <div
      className={styles.clubInfoNotice}
      style={{ maxWidth: "40rem", padding: "var(--space-4)", borderRadius: "var(--r-m)" }}
    >
      <h2 className={styles.clubInfoNoticeTitle} style={{ marginTop: 0 }}>
        Richiesta in revisione
      </h2>
      <p className={styles.pageDesc} style={{ marginBottom: "var(--space-2)" }}>
        Il team Tavò sta valutando la tua richiesta.
      </p>
      <p className={styles.pageDesc} style={{ marginBottom: 0, color: "var(--muted)", fontSize: 14 }}>
        Inviata il {formatCreatedAt(createdAt)}
      </p>
    </div>
  );
}
