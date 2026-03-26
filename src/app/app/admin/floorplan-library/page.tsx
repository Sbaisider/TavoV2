import Link from "next/link";
import styles from "../admin.module.css";
import { FloorplanLibraryClient } from "./FloorplanLibraryClient";

export default function AdminFloorplanLibraryPage() {
  return (
    <>
      <h1 className={styles.pageTitle}>Libreria layout globali</h1>
      <p className={styles.pageDesc}>
        Elenco completo dei layout globali editoriali. Da qui puoi aprire, modificare o eliminare un layout.
      </p>
      <div style={{ marginTop: "var(--space-4)", display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
        <Link href="/app/admin/floorplan-editor" className="btn primary">
          Crea layout
        </Link>
        <Link href="/app/admin/floorplan-assignments" className="btn">
          Torna alle assegnazioni
        </Link>
      </div>
      <FloorplanLibraryClient />
    </>
  );
}
