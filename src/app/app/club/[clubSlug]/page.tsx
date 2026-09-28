import Link from "next/link";
import * as tenantsRepo from "@/repos/tenants.repo";
import { sqliteDb } from "@/db";
import styles from "@/modules/club/ui/club.module.css";
import { ClubDashAutoRefresh } from "./ClubDashAutoRefresh";
import { ClubCalendar, type CalendarEvent } from "./ClubCalendar";

type Props = { params: Promise<{ clubSlug: string }> };

/** Sempre dati freschi: la dashboard mostra contatori in tempo reale. */
export const dynamic = "force-dynamic";

function count(sql: string, ...params: unknown[]): number {
  try {
    const row = sqliteDb.prepare(sql).get(...params) as { n?: number } | undefined;
    return row?.n ?? 0;
  } catch {
    return 0;
  }
}

function fetchScheduledEvents(tenantId: string): CalendarEvent[] {
  try {
    const stmt = sqliteDb.prepare(`
      SELECT
        e.id          AS id,
        e.name        AS name,
        e.date_start  AS dateStart,
        e.date_end    AS dateEnd,
        e.status      AS status,
        f.name        AS formatName
      FROM events e
      LEFT JOIN formats f ON f.id = e.format_id
      WHERE e.tenant_id = ?
        AND e.status IN ('scheduled','open')
      ORDER BY e.date_start ASC
    `);
    return stmt.all(tenantId) as CalendarEvent[];
  } catch {
    return [];
  }
}

export default async function ClubDashboardPage({ params }: Props) {
  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  const tenantId = tenant?.id ?? "";

  // 4 KPI gestionali — query reali, dati live.
  const openEvents = count(
    `SELECT COUNT(*) AS n FROM events WHERE tenant_id = ? AND status = 'open'`,
    tenantId
  );
  const scheduledEvents = count(
    `SELECT COUNT(*) AS n FROM events WHERE tenant_id = ? AND status = 'scheduled'`,
    tenantId
  );
  const pendingListEntries = count(
    `SELECT COUNT(*) AS n FROM pr_list_entries WHERE tenant_id = ? AND status = 'REQUESTED'`,
    tenantId
  );
  const staffCount = count(
    `SELECT COUNT(*) AS n FROM memberships
     WHERE tenant_id = ?
       AND revoked_at IS NULL
       AND role != 'customer'`,
    tenantId
  );

  const cards: Array<{ href: string; title: string; value: number }> = [
    { href: `/app/club/${clubSlug}/serate`, title: "Serate aperte", value: openEvents },
    { href: `/app/club/${clubSlug}/serate`, title: "Serate programmate", value: scheduledEvents },
    { href: `/app/club/${clubSlug}/serate`, title: "Iscrizioni da approvare", value: pendingListEntries },
    { href: `/app/club/${clubSlug}/sedi`, title: "Staff", value: staffCount },
  ];

  const events = fetchScheduledEvents(tenantId);

  return (
    <>
      <ClubDashAutoRefresh />
      <h1 className={styles.dashTitle}>Dashboard</h1>
      <div className={styles.kpiGrid}>
        {cards.map((c) => (
          <Link
            key={c.title}
            href={c.href}
            className={styles.kpiCard}
            style={{ textDecoration: "none", color: "inherit" }}
          >
            <span className={styles.kpiCardTitle}>{c.title}</span>
            <span className={styles.kpiCardValue}>{c.value}</span>
          </Link>
        ))}
      </div>

      <ClubCalendar events={events} clubSlug={clubSlug} />
    </>
  );
}
