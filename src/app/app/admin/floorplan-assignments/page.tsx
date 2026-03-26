import Link from "next/link";
import styles from "../admin.module.css";
import { FloorplanAssignmentsClient } from "./FloorplanAssignmentsClient";

export default function AdminFloorplanAssignmentsPage() {
  return (
    <>
      <h1 className={styles.pageTitle}>Piantine: libreria globale e assegnazioni</h1>
      <p className={styles.pageDesc}>
        Seleziona club e sede, poi assegna un layout globale alla snapshot operativa. Ogni sede ha al massimo un
        layout attivo.
      </p>
      <div style={{ marginTop: "var(--space-4)", display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
        <Link href="/app/admin/floorplan-editor" className="btn primary">
          Crea layout
        </Link>
        <Link href="/app/admin/floorplan-library" className="btn">
          Libreria layout
        </Link>
      </div>
      <FloorplanAssignmentsClient />
    </>
  );
}
