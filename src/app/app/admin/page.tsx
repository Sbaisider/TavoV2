import Link from "next/link";
import styles from "./admin.module.css";

export default function AdminDashboardPage() {
  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Area amministrativa Tavò</h1>
      <p className={styles.pageDesc}>
        Panoramica della piattaforma: richieste di affiliazione, richieste piantina, club affiliati e utenze. Gestisci tutto da qui.
      </p>
      <div className={styles.dashboardGrid}>
        <Link href="/app/admin/affiliations" className={styles.dashboardCard} style={{ textDecoration: "none", color: "inherit" }}>
          <span className={styles.dashboardCardTitle}>Richieste di affiliazione in attesa</span>
          <span className={styles.dashboardCardValue}>—</span>
          <span className={styles.dashboardCardDesc}>Richieste da esaminare e approvare o rifiutare</span>
        </Link>
        <Link href="/app/admin/layout-requests" className={styles.dashboardCard} style={{ textDecoration: "none", color: "inherit" }}>
          <span className={styles.dashboardCardTitle}>Nuove richieste piantina</span>
          <span className={styles.dashboardCardValue}>—</span>
          <span className={styles.dashboardCardDesc}>Piantina locale o sala privata, sopralluogo o materiale remoto</span>
        </Link>
        <Link href="/app/admin/clubs" className={styles.dashboardCard} style={{ textDecoration: "none", color: "inherit" }}>
          <span className={styles.dashboardCardTitle}>Club affiliati</span>
          <span className={styles.dashboardCardValue}>—</span>
          <span className={styles.dashboardCardDesc}>Locali affiliati alla piattaforma</span>
        </Link>
        <Link href="/app/admin/users" className={styles.dashboardCard} style={{ textDecoration: "none", color: "inherit" }}>
          <span className={styles.dashboardCardTitle}>Utenti</span>
          <span className={styles.dashboardCardValue}>—</span>
          <span className={styles.dashboardCardDesc}>Account registrati sulla piattaforma</span>
        </Link>
      </div>
    </>
  );
}
