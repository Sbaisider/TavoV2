import Link from "next/link";
import * as tenantsRepo from "@/repos/tenants.repo";
import { sqliteDb } from "@/db";
import styles from "@/modules/club/ui/club.module.css";
import { getActiveEventForTenant } from "@/lib/active-event";
import { countAlerts } from "@/services/warehouse.service";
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
    // Le iscrizioni si approvano in Liste, lo staff si gestisce in Team
    // (prima i link portavano a Serate e Sedi: feedback pilota 02/10/2026).
    { href: `/app/club/${clubSlug}/liste`, title: "Iscrizioni da approvare", value: pendingListEntries },
    { href: `/app/club/${clubSlug}/team`, title: "Staff", value: staffCount },
  ];

  const events = fetchScheduledEvents(tenantId);

  // Dashboard operativa: la serata di adesso e le azioni frequenti a un tap.
  const openEvent = tenantId ? await getActiveEventForTenant(tenantId) : null;
  const lowStockAlerts = tenantId ? await countAlerts(tenantId) : 0;
  const nextScheduled = !openEvent
    ? (events.find((e) => e.status === "scheduled") ?? null)
    : null;

  const quickActions: Array<{ href: string; title: string; hint: string; badge?: string }> = [
    {
      href: `/app/club/${clubSlug}/magazzino/stock`,
      title: "Carica bolla",
      hint: "Foto o PDF del DDT: legge lui prodotti e quantità",
    },
    {
      href: `/app/club/${clubSlug}/magazzino/inventario`,
      title: "Conta inventario",
      hint: "Una zona alla volta, anche dal telefono",
    },
    {
      href: `/app/club/${clubSlug}/magazzino/distinte`,
      title: "Distinte di prelievo",
      hint: "Cosa portare dal magazzino a ogni bar",
    },
    {
      href: `/app/club/${clubSlug}/magazzino/ordini-fornitori`,
      title: "Ordini fornitori",
      hint: "L'ordine pronto dai consumi, per fornitore",
    },
    {
      href: `/app/club/${clubSlug}/magazzino/alert`,
      title: "Sottoscorta",
      hint: "Prodotti sotto la soglia nelle zone",
      badge: lowStockAlerts > 0 ? String(lowStockAlerts) : undefined,
    },
    {
      href: `/app/club/${clubSlug}/guida`,
      title: "Come si usa Tavò",
      hint: "La serata tipo in una pagina",
    },
  ];

  return (
    <>
      <ClubDashAutoRefresh />
      <h1 className={styles.dashTitle}>Dashboard</h1>

      {openEvent ? (
        <div className={styles.dashNowCard}>
          <div>
            <div className={styles.dashNowTitle}>Serata aperta: {openEvent.name}</div>
            <div className={styles.dashNowMeta}>
              Tutto quello che serve stasera, a un tap.
            </div>
          </div>
          <div className={styles.dashNowActions}>
            <Link href={`/app/club/${clubSlug}/serate/${openEvent.id}`} className={styles.btnPrimary}>
              Vai alla serata
            </Link>
            <Link href={`/app/club/${clubSlug}/cambusa/ordini-serata`} className={styles.btnSecondary}>
              Ordini serata
            </Link>
            <Link href={`/app/club/${clubSlug}/tavoli`} className={styles.btnSecondary}>
              Tavoli
            </Link>
            <Link href={`/app/club/${clubSlug}/liste`} className={styles.btnSecondary}>
              Liste
            </Link>
          </div>
        </div>
      ) : nextScheduled ? (
        <div className={styles.dashNowCard}>
          <div>
            <div className={styles.dashNowTitle}>Prossima serata: {nextScheduled.name}</div>
            <div className={styles.dashNowMeta}>
              {new Date(nextScheduled.dateStart).toLocaleDateString("it-IT", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}{" "}
              — quando sei pronto, aprila da Serate.
            </div>
          </div>
          <div className={styles.dashNowActions}>
            <Link href={`/app/club/${clubSlug}/serate`} className={styles.btnPrimary}>
              Vai alle serate
            </Link>
          </div>
        </div>
      ) : (
        <div className={styles.dashNowCard}>
          <div>
            <div className={styles.dashNowTitle}>Nessuna serata in programma</div>
            <div className={styles.dashNowMeta}>Crea la prossima serata da qui.</div>
          </div>
          <div className={styles.dashNowActions}>
            <Link href={`/app/club/${clubSlug}/serate`} className={styles.btnPrimary}>
              Crea serata
            </Link>
          </div>
        </div>
      )}

      <div className={styles.dashSectionTitle}>Azioni rapide</div>
      <div className={styles.dashActionsGrid}>
        {quickActions.map((a) => (
          <Link key={a.href} href={a.href} className={styles.dashActionCard}>
            <span className={styles.dashActionTitle}>{a.title}</span>
            <span className={styles.dashActionHint}>{a.hint}</span>
            {a.badge ? <span className={styles.dashActionBadge}>{a.badge} prodotti</span> : null}
          </Link>
        ))}
      </div>

      <div className={styles.dashSectionTitle}>Situazione</div>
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
