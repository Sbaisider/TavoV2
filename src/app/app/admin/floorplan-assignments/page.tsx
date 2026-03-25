import styles from "../admin.module.css";
import { FloorplanAssignmentsClient } from "./FloorplanAssignmentsClient";

export default function AdminFloorplanAssignmentsPage() {
  return (
    <>
      <h1 className={styles.pageTitle}>Assegnazione layout alle sedi</h1>
      <p className={styles.pageDesc}>
        Attiva o disattiva layout <strong>già esistenti</strong> per sede. Non si creano piantine
        da qui: se il menu è vuoto per una sede, crea prima il layout (template o altri flussi admin).
        La richiesta piantina del club <strong>non</strong> è obbligatoria per usare questa pagina.
      </p>
      <FloorplanAssignmentsClient />
    </>
  );
}
