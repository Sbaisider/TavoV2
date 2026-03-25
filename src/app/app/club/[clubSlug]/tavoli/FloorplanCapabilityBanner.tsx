import Link from "next/link";
import type { FloorplanCapabilityState } from "@/services/floorplan-capabilities.service";
import styles from "../../club.module.css";

type Props = {
  state: FloorplanCapabilityState;
  clubSlug: string;
};

/**
 * Shown when la serata è aperta ma la sede non ha ancora piantina attiva (modalità richieste-only).
 * Distingue chiaramente i casi rispetto a “errore” o bug.
 */
export function FloorplanCapabilityBanner({ state, clubSlug }: Props) {
  const layoutRequestHref = `/app/club/${clubSlug}/layout-request`;

  if (state === "NO_FLOORPLAN_APPROVED_WAITING_LAYOUT") {
    return (
      <div className={styles.clubInfoNotice} style={{ marginBottom: "var(--space-4)" }}>
        <h2 className={styles.clubInfoNoticeTitle}>Richiesta approvata</h2>
        <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
          La richiesta della piantina è stata approvata, ma il layout non è ancora stato assegnato a questa
          location dal platform admin. Appena verrà assegnato, potrai usare la configurazione tavoli collegata
          alla piantina.
        </p>
        <p className={styles.clubInfoNoticeNote}>
          Al momento non devi fare nulla da questa sezione.
        </p>
      </div>
    );
  }

  if (state === "NO_FLOORPLAN_PENDING") {
    return (
      <div className={styles.clubInfoNotice} style={{ marginBottom: "var(--space-4)" }}>
        <h2 className={styles.clubInfoNoticeTitle}>Richiesta in revisione</h2>
        <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
          La richiesta di piantina è stata inviata ed è in attesa di valutazione da parte del team Tavò. Non è
          un errore: appena la richiesta sarà gestita, vedrai aggiornamenti qui e nelle altre sezioni collegate.
        </p>
      </div>
    );
  }

  if (state === "NO_FLOORPLAN_REJECTED") {
    return (
      <div className={styles.clubInfoNotice} style={{ marginBottom: "var(--space-4)" }}>
        <h2 className={styles.clubInfoNoticeTitle}>Richiesta non approvata</h2>
        <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
          L&apos;ultima richiesta di piantina non è stata approvata. Contatta il supporto Tavò per i dettagli e i
          passi successivi.
        </p>
      </div>
    );
  }

  if (state === "NO_FLOORPLAN_NO_REQUEST") {
    return (
      <div className={styles.clubInfoNotice} style={{ marginBottom: "var(--space-4)" }}>
        <h2 className={styles.clubInfoNoticeTitle}>Piantina non ancora richiesta</h2>
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
          Per questa sede non risulta una piantina attiva e non c&apos;è una richiesta inviata. Per avviare il
          processo, invia una richiesta di piantina: dopo l&apos;approvazione il team assegnerà il layout alla
          location.
        </p>
        <Link href={layoutRequestHref} className="btn primary">
          Vai a Richiesta piantina
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.clubInfoNotice} style={{ marginBottom: "var(--space-4)" }}>
      <h2 className={styles.clubInfoNoticeTitle}>Piantina non attiva su questa sede</h2>
      <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
        Il club ha già una o più piantine su altre sedi, ma per la location della serata aperta non risulta un
        layout assegnato e attivo. Verifica la sezione Piantine o Sedi, oppure contatta il supporto Tavò per
        l&apos;assegnazione su questa sede.
      </p>
    </div>
  );
}
