import styles from "../admin.module.css";

export default function AdminClubsPage() {
  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Club affiliati</h1>
      <p className={styles.pageDesc}>
        Elenco dei locali affiliati alla piattaforma Tavò: nome, città, referente e stato dell’affiliazione.
      </p>
      <div className={styles.sectionStack}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Nome locale</th>
                <th>Città</th>
                <th>Proprietario / referente</th>
                <th>Stato affiliazione</th>
                <th>Data creazione</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={5} className={styles.emptyState}>
                  Nessun club affiliato. I locali approvati appariranno qui.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
