import Link from "next/link";
import { FloorplanLayoutEditorClient } from "./FloorplanLayoutEditorClient";
import styles from "../../../admin.module.css";

type Props = { params: Promise<{ layoutId: string }> };

export default async function EditFloorplanLayoutPage({ params }: Props) {
  const { layoutId } = await params;
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)", marginBottom: "var(--space-4)" }}>
        <Link href="/app/admin/floorplans" className="btn small">
          ← Layout piantine
        </Link>
        <h1 className={styles.pageTitle} style={{ margin: 0 }}>
          Modifica layout
        </h1>
      </div>
      <FloorplanLayoutEditorClient layoutId={layoutId} />
    </>
  );
}
