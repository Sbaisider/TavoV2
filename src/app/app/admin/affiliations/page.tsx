import styles from "../admin.module.css";
import { listPendingAffiliationRequests } from "@/services/requests.service";
import { AffiliationRowActions } from "./AffiliationRowActions";

/** Always fetch fresh pending list so after approve/reject, router.refresh() shows the correct state. */
export const dynamic = "force-dynamic";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default async function AdminAffiliationsPage() {
  const items = await listPendingAffiliationRequests();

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
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className={styles.emptyState}>
                    Nessuna richiesta da mostrare. Le richieste in attesa appariranno qui.
                  </td>
                </tr>
              ) : (
                items.map((req) => (
                  <tr key={req.id}>
                    <td>{req.clubName ?? "—"}</td>
                    <td>{req.city ?? "—"}</td>
                    <td>{req.requestedByEmail ?? "—"}</td>
                    <td>{formatDate(req.createdAt)}</td>
                    <td>{req.status}</td>
                    <td>
                      <AffiliationRowActions requestId={req.id} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
