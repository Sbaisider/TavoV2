import styles from "../admin.module.css";
import { FloorplanAssignmentsClient } from "./FloorplanAssignmentsClient";

export default function AdminFloorplanAssignmentsPage() {
  return (
    <>
      <h1 className={styles.pageTitle}>Assegnazione layout alle sedi</h1>
      <p className={styles.pageDesc}>
        Seleziona un club, visualizza le sedi e assegna/disassegna il layout operativo
        (floorplan attivo) per location.
      </p>
      <FloorplanAssignmentsClient />
    </>
  );
}
