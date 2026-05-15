import Link from "next/link";
import styles from "../admin.module.css";
import { FloorplanLibraryClient } from "../floorplan-library/FloorplanLibraryClient";
import { FloorplanAssignmentsClient } from "../floorplan-assignments/FloorplanAssignmentsClient";
import { FloorplanRequestsListClient } from "../floorplan-requests/FloorplanRequestsListClient";
import { PiantineTabsNav } from "./PiantineTabsNav";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{ tab?: string | string[] }>;
};

type Tab = "libreria" | "assegnazioni" | "richieste";
const VALID_TABS: Tab[] = ["libreria", "assegnazioni", "richieste"];

function resolveTab(raw?: string | string[]): Tab {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (v && (VALID_TABS as string[]).includes(v)) return v as Tab;
  return "libreria";
}

export default async function AdminPiantinePage({ searchParams }: Props) {
  const sp = await searchParams;
  const active = resolveTab(sp.tab);

  return (
    <>
      <div className={styles.pageHead}>
        <h1 className={styles.pageTitle}>Piantine</h1>
        {active === "libreria" ? (
          <Link href="/app/admin/floorplan-editor" className={styles.adminTabPrimary}>
            <span aria-hidden style={{ fontSize: 16, lineHeight: 1, fontWeight: 700 }}>＋</span>
            <span>Nuova piantina</span>
          </Link>
        ) : null}
      </div>

      <PiantineTabsNav />

      <div className={styles.adminTabContent}>
        {active === "libreria" ? <FloorplanLibraryClient /> : null}
        {active === "assegnazioni" ? <FloorplanAssignmentsClient /> : null}
        {active === "richieste" ? <FloorplanRequestsListClient /> : null}
      </div>
    </>
  );
}
