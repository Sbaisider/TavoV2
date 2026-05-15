import { sqliteDb } from "@/db";
import styles from "../../personal.module.css";
import { ClubSearchList, type ClubItem } from "./ClubSearchList";
import Link from "next/link";

export const dynamic = "force-dynamic";

function fetchAffiliatedClubs(): ClubItem[] {
  try {
    const stmt = sqliteDb.prepare(`
      SELECT
        t.id    AS id,
        t.name  AS name,
        t.slug  AS slug,
        (
          SELECT ar.city
          FROM access_requests ar
          WHERE ar.target_tenant_id = t.id
            AND ar.type = 'AFFILIATE_CLUB'
            AND ar.status = 'APPROVED'
          ORDER BY ar.reviewed_at DESC
          LIMIT 1
        ) AS city
      FROM tenants t
      WHERE t.type = 'club' AND t.status = 'active'
      ORDER BY t.name COLLATE NOCASE ASC
    `);
    return stmt.all() as ClubItem[];
  } catch {
    return [];
  }
}

export default function UniscitiAListaPage() {
  const clubs = fetchAffiliatedClubs();

  return (
    <>
      <div className={styles.pageHead}>
        <div>
          <Link href="/app/personal/liste" className={styles.crumbBack}>
            <span aria-hidden>←</span> Liste
          </Link>
          <h1 className={styles.pageTitle}>Unisciti ad una lista</h1>
        </div>
      </div>

      <ClubSearchList items={clubs} />
    </>
  );
}
