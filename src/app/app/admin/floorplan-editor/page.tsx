import Link from "next/link";
import styles from "../admin.module.css";
import { FloorplanEditorClient } from "./FloorplanEditorClient";

export default async function AdminFloorplanEditorPage(props: {
  searchParams?: Promise<{ layoutId?: string }>;
}) {
  const sp = props.searchParams ? await props.searchParams : undefined;
  const layoutId = typeof sp?.layoutId === "string" ? sp.layoutId.trim() : "";

  return (
    <>
      <h1 className={styles.pageTitle}>Editor layout globali</h1>
      <p className={styles.pageDesc}>
        Crea layout riutilizzabili nella libreria globale. Le sedi usano solo snapshot materializzate dal flusso di
        assegnazione.
      </p>
      <div style={{ marginTop: "var(--space-4)" }}>
        <Link href="/app/admin/floorplan-assignments" className="btn">
          Torna alle assegnazioni
        </Link>
      </div>
      <FloorplanEditorClient layoutId={layoutId || undefined} />
    </>
  );
}
