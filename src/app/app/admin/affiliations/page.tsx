import styles from "../admin.module.css";
import { listPendingAffiliationRequests } from "@/services/requests.service";
import { AffiliationRow } from "./AffiliationRow";

/** Always fetch fresh pending list so after approve/reject, router.refresh() shows the correct state. */
export const dynamic = "force-dynamic";

export default async function AdminAffiliationsPage() {
  const items = await listPendingAffiliationRequests();
  const count = items.length;

  return (
    <>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>Richieste di affiliazione</h1>
        </div>
        <span className={styles.countPill}>
          {count} {count === 1 ? "richiesta" : "richieste"}
        </span>
      </div>

      <div className={styles.sectionStack}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Locale</th>
                <th>Città</th>
                <th>Email richiedente</th>
                <th>Data richiesta</th>
                <th className={styles.thActions}>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {count === 0 ? (
                <tr>
                  <td colSpan={5} className={styles.emptyState}>
                    Nessuna richiesta da mostrare. Le richieste in attesa appariranno qui.
                  </td>
                </tr>
              ) : (
                items.map((req) => <AffiliationRow key={req.id} req={req} />)
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
