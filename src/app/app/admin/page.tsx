import Link from "next/link";
import styles from "./admin.module.css";
import { sqliteDb } from "@/db";
import { AdminDashboardAutoRefresh } from "./AdminDashboardAutoRefresh";

/** Sempre dati freschi: la dashboard mostra contatori in tempo reale. */
export const dynamic = "force-dynamic";

function countScalar(sql: string, ...params: unknown[]): number {
  try {
    const row = sqliteDb.prepare(sql).get(...params) as { n?: number } | undefined;
    return row?.n ?? 0;
  } catch {
    return 0;
  }
}

export default async function AdminDashboardPage() {
  const pendingAffiliations = countScalar(
    `SELECT COUNT(*) AS n FROM access_requests WHERE status = 'PENDING' AND type = 'AFFILIATE_CLUB'`
  );
  const pendingFloorplanRequests = countScalar(
    `SELECT COUNT(*) AS n FROM floorplan_requests WHERE status = 'PENDING'`
  );
  const affiliatedClubs = countScalar(
    `SELECT COUNT(*) AS n FROM tenants WHERE type = 'club' AND status = 'active'`
  );
  // Esclude i platform admin: nel contatore "Utenti" si mostrano solo gli utenti finali della piattaforma.
  const totalUsers = countScalar(
    `SELECT COUNT(*) AS n FROM users u WHERE NOT EXISTS (SELECT 1 FROM platform_admins pa WHERE pa.user_id = u.id)`
  );

  const cards: Array<{ href: string; title: string; value: number }> = [
    { href: "/app/admin/affiliations", title: "Richieste di affiliazione", value: pendingAffiliations },
    { href: "/app/admin/piantine?tab=richieste", title: "Richieste piantina", value: pendingFloorplanRequests },
    { href: "/app/admin/tenants", title: "Tenant attivi", value: affiliatedClubs },
    { href: "/app/admin/users", title: "Utenti", value: totalUsers },
  ];

  return (
    <>
      <AdminDashboardAutoRefresh />
      <h1 className={styles.pageTitle}>Panoramica</h1>
      <div className={styles.dashboardGrid}>
        {cards.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            className={styles.dashboardCard}
            style={{ textDecoration: "none", color: "inherit" }}
          >
            <span className={styles.dashboardCardTitle}>{c.title}</span>
            <span className={styles.dashboardCardValue}>{c.value}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
