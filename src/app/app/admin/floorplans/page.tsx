import { Suspense } from "react";
import { FloorplansListClient } from "./FloorplansListClient";
import styles from "../admin.module.css";

export default function AdminFloorplansPage() {
  return (
    <>
      <h1 className={styles.pageTitle}>Layout piantine</h1>
      <p className={styles.pageDesc}>
        Layout editoriali per tenant (JSON). Inserisci l’ID del tenant per caricare i layout. Apri un draft in modifica per usare l’editor.
      </p>
      <Suspense fallback={<p className={styles.pageDesc}>Caricamento…</p>}>
        <FloorplansListClient />
      </Suspense>
    </>
  );
}
