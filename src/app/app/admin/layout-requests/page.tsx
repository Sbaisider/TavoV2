import styles from "../admin.module.css";

export default function AdminLayoutRequestsPage() {
  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Richieste piantina e sopralluogo</h1>
      <p className={styles.pageDesc}>
        Panoramica delle richieste di piantina locale o sala privata e delle modalità di invio (sopralluogo in sede o materiale remoto). Solo i club già affiliati possono richiedere la piantina; qui le gestisci come amministratore.
      </p>
      <div className={styles.sectionStack}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Club</th>
                <th>Città</th>
                <th>Referente</th>
                <th>Tipo richiesta</th>
                <th>Modalità</th>
                <th>Stato</th>
                <th>Data</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={8} className={styles.emptyState}>
                  Nessuna richiesta piantina. Le richieste (solo sala privata, locale completo o aggiornamento piantina) appariranno qui con stato: Nuova, In revisione, In corso, Completata, Rifiutata.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
