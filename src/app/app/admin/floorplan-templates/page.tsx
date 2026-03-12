import Link from "next/link";
import { TemplatesListClient } from "./TemplatesListClient";
import styles from "../admin.module.css";

export default function AdminFloorplanTemplatesPage() {
  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Template piantine</h1>
      <p className={styles.pageDesc}>
        I template sono la base strutturale delle piantine (solo forme ed etichette). Creane uno, modificalo nell’editor, poi assegnalo ai club. I club riceveranno una copia derivata che potranno poi personalizzare con i tavoli.
      </p>
      <div className={styles.sectionStack}>
        <Link href="/app/admin/floorplan-templates/new" className="btn primary">
          Nuovo template
        </Link>
        <TemplatesListClient />
      </div>
    </>
  );
}
