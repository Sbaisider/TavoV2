import { FloorplanRequestsListClient } from "./FloorplanRequestsListClient";
import styles from "../admin.module.css";

export default function AdminFloorplanRequestsPage() {
  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Richieste piantina</h1>
      <p className={styles.pageDesc}>
        I club (owner/manager) possono richiedere una piantina. Qui puoi approvare o rifiutare e, in caso di approvazione, assegnare un template: verrà creata una piantina derivata per il club.
      </p>
      <FloorplanRequestsListClient />
    </>
  );
}
