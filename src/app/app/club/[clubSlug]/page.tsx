import Link from "next/link";
import styles from "../club.module.css";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function ClubDashboardPage({ params }: Props) {
  const { clubSlug } = await params;
  const layoutRequestHref = `/app/club/${clubSlug}/layout-request`;

  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Area locale Tavò</h1>
      <p className={styles.pageDesc}>
        Il tuo spazio operativo per il locale affiliato. Da qui gestirai eventi, liste PR e le richieste di accesso. Una delle prime azioni disponibili è richiedere la piantina del privé o del locale.
      </p>
      <div className={styles.cardGrid}>
        <article className={styles.card}>
          <h2 className={styles.cardTitle}>Il tuo spazio affiliato</h2>
          <p className={styles.cardDesc}>
            Questo è lo spazio Tavò dedicato al tuo locale. L&apos;affiliazione è attiva: qui troverai gli strumenti per eventi, liste PR e gestione delle richieste, man mano che li attiveremo.
          </p>
        </article>
        <Link href={layoutRequestHref} className={styles.card} style={{ textDecoration: "none", color: "inherit" }}>
          <h2 className={styles.cardTitle}>Richiesta piantina</h2>
          <p className={styles.cardDesc}>
            Richiedi la piantina del locale o della sola sala privata. Puoi indicare se preferisci un sopralluogo in sede o l&apos;invio di materiale da remoto. Dopo l&apos;invio, il team Tavò valuterà la richiesta.
          </p>
          <span className="nav-link" style={{ marginTop: "var(--space-2)", fontWeight: 600 }}>
            Vai alla richiesta →
          </span>
        </Link>
        <article className={styles.card} style={{ gridColumn: "1 / -1" }}>
          <h2 className={styles.cardTitle}>Cosa troverai qui</h2>
          <p className={styles.cardDesc}>
            In questo spazio saranno disponibili: richiesta e gestione della piantina locale o privé, pubblicazione eventi, liste PR, gestione richieste di accesso e gli altri strumenti dedicati ai locali affiliati Tavò.
          </p>
        </article>
      </div>
    </>
  );
}
