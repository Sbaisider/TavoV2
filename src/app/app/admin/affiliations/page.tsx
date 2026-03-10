import styles from "./admin.module.css";

export default function AdminAffiliationsPage() {
  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Richieste di affiliazione</h1>
      <p className={styles.pageDesc}>
        Gestisci le richieste di affiliazione dei locali alla piattaforma Tavò. Approva o rifiuta le richieste e mantieni aggiornato l’elenco dei club affiliati.
      </p>
      <div className={styles.sectionStack}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Locale</th>
                <th>Città</th>
                <th>Email richiedente</th>
                <th>Data richiesta</th>
                <th>Stato</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={6} className={styles.emptyState}>
                  Nessuna richiesta da mostrare. Le richieste in attesa appariranno qui.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
