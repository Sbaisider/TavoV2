import styles from "../admin.module.css";

export default function AdminUsersPage() {
  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Utenti</h1>
      <p className={styles.pageDesc}>
        Panoramica degli account registrati sulla piattaforma: nome o email, tipo di account, eventuale club collegato e data di registrazione.
      </p>
      <div className={styles.sectionStack}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Nome / Email</th>
                <th>Tipo account</th>
                <th>Club collegato</th>
                <th>Data registrazione</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={4} className={styles.emptyState}>
                  Nessun utente da mostrare. Gli account registrati appariranno qui.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
