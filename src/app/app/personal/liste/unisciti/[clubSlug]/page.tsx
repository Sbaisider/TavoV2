import Link from "next/link";
import { redirect } from "next/navigation";
import { sqliteDb } from "@/db";
import styles from "../../../personal.module.css";
import { JoinListButton } from "./JoinListButton";
import { requireSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

type ClubDetail = { id: string; name: string; slug: string; city: string | null };
type ListRow = {
  prListId: string;
  listName: string;
  visibility: string;
  eventId: string;
  eventName: string;
  eventDateStart: string;
  alreadyJoined: number; // 0 | 1
};

function fetchClub(slug: string): ClubDetail | null {
  try {
    const stmt = sqliteDb.prepare(`
      SELECT
        t.id   AS id,
        t.name AS name,
        t.slug AS slug,
        (
          SELECT ar.city
          FROM access_requests ar
          WHERE ar.target_tenant_id = t.id AND ar.type = 'AFFILIATE_CLUB' AND ar.status = 'APPROVED'
          ORDER BY ar.reviewed_at DESC LIMIT 1
        ) AS city
      FROM tenants t
      WHERE t.slug = ? AND t.type = 'club' AND t.status = 'active'
      LIMIT 1
    `);
    return (stmt.get(slug) as ClubDetail | undefined) ?? null;
  } catch {
    return null;
  }
}

function fetchPublicLists(tenantId: string, userId: string): ListRow[] {
  try {
    // Eventi futuri pubblici/aperti del club con le loro liste PR PUBLIC
    const nowIso = new Date().toISOString();
    const stmt = sqliteDb.prepare(`
      SELECT
        pl.id          AS prListId,
        pl.name        AS listName,
        pl.visibility  AS visibility,
        e.id           AS eventId,
        e.name         AS eventName,
        e.date_start   AS eventDateStart,
        EXISTS(
          SELECT 1 FROM pr_list_entries ple
          WHERE ple.pr_list_id = pl.id
            AND ple.user_id = ?
            AND ple.status IN ('REQUESTED','APPROVED','CHECKED_IN')
        ) AS alreadyJoined
      FROM pr_lists pl
      INNER JOIN events e ON e.id = pl.event_id
      WHERE pl.tenant_id = ?
        AND pl.visibility = 'PUBLIC'
        AND e.visibility = 'PUBLIC'
        AND e.status IN ('open','scheduled')
        AND e.date_end >= ?
      ORDER BY e.date_start ASC
    `);
    return stmt.all(userId, tenantId, nowIso) as ListRow[];
  } catch {
    return [];
  }
}

function formatEventDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default async function ClubDetailPage({ params }: { params: Promise<{ clubSlug: string }> }) {
  const session = await requireSession();
  const { clubSlug } = await params;
  const club = fetchClub(clubSlug);
  if (!club) {
    redirect("/app/personal/liste/unisciti");
  }
  const lists = fetchPublicLists(club.id, session.uid);

  return (
    <>
      <div className={styles.pageHead}>
        <div>
          <Link href="/app/personal/liste/unisciti" className={styles.crumbBack}>
            <span aria-hidden>←</span> Discoteche
          </Link>
          <h1 className={styles.pageTitle}>{club.name}</h1>
          {club.city ? <p className={styles.pageSub}>{club.city}</p> : null}
        </div>
      </div>

      {lists.length === 0 ? (
        <div className={styles.emptyBox}>
          <p className={styles.emptyTitle}>Nessuna lista disponibile al momento</p>
          <p className={styles.emptyBody}>Le liste pubbliche dei prossimi eventi appariranno qui.</p>
        </div>
      ) : (
        <ul className={styles.listCards}>
          {lists.map((l) => (
            <li key={l.prListId} className={styles.listCard}>
              <div className={styles.listCardHead}>
                <div className={styles.listCardClub}>{l.eventName}</div>
                {l.alreadyJoined ? (
                  <span className={styles.entryStatusPill} data-status="approved">
                    Iscritto
                  </span>
                ) : null}
              </div>
              <h3 className={styles.listCardTitle}>Lista &quot;{l.listName}&quot;</h3>
              <p className={styles.listCardMeta}>
                <span>{formatEventDate(l.eventDateStart)}</span>
              </p>
              <div className={styles.listCardActions}>
                <JoinListButton prListId={l.prListId} alreadyJoined={Boolean(l.alreadyJoined)} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
