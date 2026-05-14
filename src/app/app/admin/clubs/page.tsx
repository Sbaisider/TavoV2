import styles from "../admin.module.css";
import { sqliteDb } from "@/db";
import { AdminClubsList, type ClubRow } from "./AdminClubsList";

/** Sempre dati freschi — la lista club deve riflettere lo stato corrente. */
export const dynamic = "force-dynamic";

function fetchClubs(): ClubRow[] {
  try {
    const stmt = sqliteDb.prepare(`
      SELECT
        t.id           AS id,
        t.name         AS name,
        t.status       AS status,
        t.created_at   AS createdAt,
        (
          SELECT ar.city
          FROM access_requests ar
          WHERE ar.target_tenant_id = t.id
            AND ar.type = 'AFFILIATE_CLUB'
            AND ar.status = 'APPROVED'
          ORDER BY ar.reviewed_at DESC
          LIMIT 1
        ) AS city,
        (
          SELECT u.email
          FROM memberships m
          INNER JOIN users u ON u.id = m.user_id
          WHERE m.tenant_id = t.id
            AND m.role = 'owner'
            AND m.revoked_at IS NULL
          ORDER BY m.created_at ASC
          LIMIT 1
        ) AS ownerEmail
      FROM tenants t
      WHERE t.type = 'club'
      ORDER BY t.created_at DESC
    `);
    return stmt.all() as ClubRow[];
  } catch {
    return [];
  }
}

export default function AdminClubsPage() {
  const items = fetchClubs();

  return (
    <>
      <h1 className={styles.pageTitle}>Club affiliati</h1>
      <div className={styles.sectionStack}>
        <AdminClubsList items={items} />
      </div>
    </>
  );
}
