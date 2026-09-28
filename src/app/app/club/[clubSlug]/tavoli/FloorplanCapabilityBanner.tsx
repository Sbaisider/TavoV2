import Link from "next/link";
import type { FloorplanCapabilityState } from "@/services/floorplan-capabilities.service";
import styles from "@/modules/club/ui/club.module.css";

type Props = {
  state: FloorplanCapabilityState;
  clubSlug: string;
};

/**
 * Banner mostrato quando la serata è aperta ma la sede non ha piantina attiva.
 * Testi essenziali, bottone allineato al pattern Tavò (.pageCta — outline soft amber).
 */
export function FloorplanCapabilityBanner({ state, clubSlug }: Props) {
  const piantineHref = `/app/club/${clubSlug}/piantine`;

  if (state === "NO_FLOORPLAN_APPROVED_WAITING_LAYOUT") {
    return (
      <div className={styles.clubInfoNotice} style={{ marginBottom: "var(--space-4)" }}>
        <h2 className={styles.clubInfoNoticeTitle}>Richiesta approvata</h2>
        <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
          Layout non ancora assegnato a questa sede.
        </p>
      </div>
    );
  }

  if (state === "NO_FLOORPLAN_PENDING") {
    return (
      <div className={styles.clubInfoNotice} style={{ marginBottom: "var(--space-4)" }}>
        <h2 className={styles.clubInfoNoticeTitle}>Richiesta in revisione</h2>
        <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
          La richiesta di piantina è in valutazione.
        </p>
      </div>
    );
  }

  if (state === "NO_FLOORPLAN_REJECTED") {
    return (
      <div className={styles.clubInfoNotice} style={{ marginBottom: "var(--space-4)" }}>
        <h2 className={styles.clubInfoNoticeTitle}>Richiesta non approvata</h2>
        <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
          Contatta il supporto Tavò per i passi successivi.
        </p>
      </div>
    );
  }

  if (state === "NO_FLOORPLAN_NO_REQUEST") {
    return (
      <div className={styles.clubInfoNotice} style={{ marginBottom: "var(--space-4)" }}>
        <h2 className={styles.clubInfoNoticeTitle}>Piantina non ancora richiesta</h2>
        <Link href={piantineHref} className={styles.pageCta} style={{ marginTop: "var(--space-3)" }}>
          Richiedi piantina
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.clubInfoNotice} style={{ marginBottom: "var(--space-4)" }}>
      <h2 className={styles.clubInfoNoticeTitle}>Piantina non attiva</h2>
      <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
        Verifica la sezione Piantine o contatta il supporto Tavò.
      </p>
    </div>
  );
}
