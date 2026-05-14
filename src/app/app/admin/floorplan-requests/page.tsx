import { FloorplanRequestsListClient } from "./FloorplanRequestsListClient";
import styles from "../admin.module.css";

export default function AdminFloorplanRequestsPage() {
  return (
    <>
      <h1 className={styles.pageTitle}>Richieste piantina</h1>
      <FloorplanRequestsListClient />
    </>
  );
}
