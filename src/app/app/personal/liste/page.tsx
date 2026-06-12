import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { sqliteDb } from "@/db";
import styles from "../personal.module.css";
import { EntryQrButton } from "./EntryQrButton";

/** Dati freschi: la lista delle liste deve riflettere lo stato corrente. */
export const dynamic = "force-dynamic";

type UserListRow = {
  prListId: string;
  entryId: string;
  listName: string;
  eventName: string;
  eventDateStart: string;
  clubName: string;
  clubSlug: string;
  entryStatus: string;
};

function fetchUserLists(userId: string): UserListRow[] {
  try {
    const stmt = sqliteDb.prepare(`
      SELECT
        pl.id            AS prListId,
        ple.id           AS entryId,
        pl.name          AS listName,
        e.name           AS eventName,
        e.date_start     AS eventDateStart,
        t.name           AS clubName,
        t.slug           AS clubSlug,
        ple.status       AS entryStatus
      FROM pr_list_entries ple
      INNER JOIN pr_lists pl ON pl.id = ple.pr_list_id
      INNER JOIN events e    ON e.id = ple.event_id
      INNER JOIN tenants t   ON t.id = ple.tenant_id
      WHERE ple.user_id = ?
      GROUP BY pl.id
      ORDER BY e.date_start DESC
    `);
    return stmt.all(userId) as UserListRow[];
  } catch {
    return [];
  }
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "long", year: "numeric" });
  } catch {
    return iso;
  }
}

function entryStatusLabel(s: string): string {
  switch (s) {
    case "REQUESTED":
      return "In attesa";
    case "APPROVED":
      return "Confermata";
    case "REJECTED":
      return "Rifiutata";
    case "CHECKED_IN":
      return "Check-in";
    case "CANCELLED":
      return "Annullata";
    default:
      return s;
  }
}

export default async function PersonalListePage() {
  const session = await requireSession();
  const items = fetchUserLists(session.uid);

  return (
    <>
      <div className={styles.pageHead}>
        <h1 className={styles.pageTitle}>Liste</h1>
        <Link href="/app/personal/liste/unisciti" className={styles.btnPrimary}>
          <span aria-hidden className={styles.btnIconPlus}>＋</span>
          <span>Unisciti ad una lista</span>
        </Link>
      </div>

      {items.length === 0 ? (
        <div className={styles.emptyBox}>
          <p className={styles.emptyTitle}>Non fai parte a nessuna lista</p>
        </div>
      ) : (
        <ul className={styles.listCards}>
          {items.map((it) => (
            <li key={it.prListId} className={styles.listCard}>
              <div className={styles.listCardHead}>
                <div className={styles.listCardClub}>{it.clubName}</div>
                <span className={styles.entryStatusPill} data-status={it.entryStatus.toLowerCase()}>
                  {entryStatusLabel(it.entryStatus)}
                </span>
              </div>
              <h3 className={styles.listCardTitle}>{it.eventName}</h3>
              <p className={styles.listCardMeta}>
                <span>{formatDate(it.eventDateStart)}</span>
                <span aria-hidden> · </span>
                <span>Lista &quot;{it.listName}&quot;</span>
              </p>
              {it.entryStatus === "APPROVED" || it.entryStatus === "CHECKED_IN" ? (
                <div style={{ marginTop: 10 }}>
                  <EntryQrButton entryId={it.entryId} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
