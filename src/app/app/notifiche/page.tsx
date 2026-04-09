"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import appStyles from "../app.module.css";
import styles from "./notifiche.module.css";

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  readAt: string | null;
  createdAt: string;
};

type ReadFilter = "all" | "unread" | "read";

/** yyyy-mm-dd → inizio giornata locale */
function parseLocalDateStart(ymd: string): number {
  const [y, m, d] = ymd.split("-").map((x) => parseInt(x, 10));
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

/** Fine giornata locale (inclusiva) per yyyy-mm-dd */
function localDayEndTs(ymd: string): number {
  const [y, m, d] = ymd.split("-").map((x) => parseInt(x, 10));
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

function formatRelativeTime(iso: string): string {
  const d = new Date(iso);
  const now = Date.now();
  const diffMs = now - d.getTime();
  const sec = Math.floor(diffMs / 1000);
  if (sec < 45) return "Adesso";
  const min = Math.floor(sec / 60);
  if (min < 60) return min <= 1 ? "1 min fa" : `${min} min fa`;
  const h = Math.floor(min / 60);
  if (h < 24) return h === 1 ? "1 ora fa" : `${h} ore fa`;
  const days = Math.floor(h / 24);
  if (days < 7) return days === 1 ? "Ieri" : `${days} giorni fa`;
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });
}

function IconBell() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22z"
        fill="currentColor"
        opacity="0.35"
      />
      <path
        d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconSuccess() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.35" />
      <path d="M8 12l2.5 2.5L16 9" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconReject() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.35" />
      <path d="M9 9l6 6M15 9l-6 6" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

function NotifIcon({ type }: { type: string }) {
  if (type === "affiliation_approved") {
    return (
      <span className={`${styles.iconWrap} ${styles.iconWrapSuccess}`}>
        <IconSuccess />
      </span>
    );
  }
  if (type === "affiliation_rejected") {
    return (
      <span className={`${styles.iconWrap} ${styles.iconWrapWarning}`}>
        <IconReject />
      </span>
    );
  }
  return (
    <span className={styles.iconWrap}>
      <IconBell />
    </span>
  );
}

function NotifCtas({ n }: { n: Notification }) {
  if (n.type === "affiliation_rejected") {
    return (
      <div className={styles.actions}>
        <Link href="/app/affiliazione" className={styles.cta}>
          Nuova richiesta di affiliazione →
        </Link>
      </div>
    );
  }
  return null;
}

export default function NotifichePage() {
  const [list, setList] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [readFilter, setReadFilter] = useState<ReadFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/me/notifications", { credentials: "include" })
      .then((res) => res.json())
      .then((json) => {
        if (cancelled || !json.ok) return;
        setList(json.data?.notifications ?? []);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const unreadCount = list.filter((n) => !n.readAt).length;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let effFrom = dateFrom;
    let effTo = dateTo;
    if (effFrom && effTo && effFrom > effTo) {
      [effFrom, effTo] = [effTo, effFrom];
    }
    const fromTs = effFrom ? parseLocalDateStart(effFrom) : null;
    const toTs = effTo ? localDayEndTs(effTo) : null;

    return list.filter((n) => {
      if (readFilter === "unread" && n.readAt) return false;
      if (readFilter === "read" && !n.readAt) return false;

      const t = new Date(n.createdAt).getTime();
      if (fromTs !== null && t < fromTs) return false;
      if (toTs !== null && t > toTs) return false;

      if (q) {
        const hay = `${n.title}\n${n.body ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [list, readFilter, searchQuery, dateFrom, dateTo]);

  function resetFilters() {
    setReadFilter("all");
    setSearchQuery("");
    setDateFrom("");
    setDateTo("");
  }

  async function markRead(id: string) {
    setMarkingId(id);
    try {
      const res = await fetch("/api/me/notifications/read", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        setList((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
      }
    } finally {
      setMarkingId(null);
    }
  }

  return (
    <main className={appStyles.page}>
      <section className={`section ${styles.section}`}>
        <div className={`container ${styles.containerWide}`}>
          <div className={styles.wrap}>
            <Link href="/app" className={styles.back}>
              <span aria-hidden>←</span>
              Torna all&apos;hub
            </Link>

            <div className={styles.inbox}>
              <header className={styles.inboxHeader}>
                <div className={styles.inboxHeaderMain}>
                  <p className={styles.kicker}>Inbox piattaforma</p>
                  <h1 className={styles.title}>Centro notifiche</h1>
                </div>
                {!loading && list.length > 0 ? (
                  <div className={styles.inboxHeaderAside}>
                    <span className={styles.statTotal}>
                      {list.length === 1 ? "1 messaggio" : `${list.length} messaggi`}
                    </span>
                    {unreadCount > 0 ? (
                      <span className={styles.badgeUnread}>
                        {unreadCount === 1 ? "1 non letto" : `${unreadCount} non letti`}
                      </span>
                    ) : (
                      <span className={styles.badgeAllRead}>Tutti letti</span>
                    )}
                  </div>
                ) : null}
              </header>

              <div className={styles.inboxBody}>
                {loading ? (
                  <p className={styles.loading} role="status">
                    Caricamento elenco…
                  </p>
                ) : list.length === 0 ? (
                  <div className={styles.empty}>
                    <div className={styles.emptyIcon} aria-hidden>
                      <IconBell />
                    </div>
                    <p style={{ margin: 0, fontWeight: 600, color: "var(--text)" }}>Inbox vuota</p>
                    <p style={{ margin: "var(--space-2) 0 0", fontSize: 14 }}>
                      Non hai ancora notifiche. Quando arrivano aggiornamenti da Tavò, compariranno in questa lista.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className={styles.filterBar}>
                      <div className={styles.filterRow}>
                        <span className={styles.filterLabel} id="notif-filter-read-label">
                          Stato
                        </span>
                        <div
                          className={styles.segmentGroup}
                          role="group"
                          aria-labelledby="notif-filter-read-label"
                        >
                          <button
                            type="button"
                            className={`${styles.segment} ${readFilter === "all" ? styles.segmentActive : ""}`}
                            aria-pressed={readFilter === "all"}
                            onClick={() => setReadFilter("all")}
                          >
                            Tutte
                          </button>
                          <button
                            type="button"
                            className={`${styles.segment} ${readFilter === "unread" ? styles.segmentActive : ""}`}
                            aria-pressed={readFilter === "unread"}
                            onClick={() => setReadFilter("unread")}
                          >
                            Non letti
                          </button>
                          <button
                            type="button"
                            className={`${styles.segment} ${readFilter === "read" ? styles.segmentActive : ""}`}
                            aria-pressed={readFilter === "read"}
                            onClick={() => setReadFilter("read")}
                          >
                            Letti
                          </button>
                        </div>
                      </div>

                      <div className={`${styles.filterRow} ${styles.filterRowFull}`}>
                        <label className={styles.filterLabel} htmlFor="notif-search">
                          Cerca
                        </label>
                        <input
                          id="notif-search"
                          type="search"
                          className={styles.searchInput}
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Titolo o testo del messaggio…"
                          autoComplete="off"
                        />
                      </div>

                      <div className={`${styles.filterRow} ${styles.filterRowFull}`}>
                        <span className={styles.filterLabel} id="notif-filter-dates-label">
                          Data
                        </span>
                        <div
                          className={styles.dateRange}
                          role="group"
                          aria-labelledby="notif-filter-dates-label"
                        >
                          <div className={styles.dateField}>
                            <label htmlFor="notif-date-from">Dal</label>
                            <input
                              id="notif-date-from"
                              type="date"
                              className={styles.dateInput}
                              value={dateFrom}
                              onChange={(e) => setDateFrom(e.target.value)}
                            />
                          </div>
                          <span className={styles.dateSep} aria-hidden>
                            —
                          </span>
                          <div className={styles.dateField}>
                            <label htmlFor="notif-date-to">Al</label>
                            <input
                              id="notif-date-to"
                              type="date"
                              className={styles.dateInput}
                              value={dateTo}
                              onChange={(e) => setDateTo(e.target.value)}
                            />
                          </div>
                        </div>
                      </div>

                      {filtered.length < list.length ? (
                        <p className={styles.filterHint}>
                          Mostrando {filtered.length} di {list.length}
                        </p>
                      ) : null}
                    </div>

                    {filtered.length === 0 ? (
                      <div className={`${styles.empty} ${styles.emptyNoTopRule}`}>
                        <p style={{ margin: 0, fontWeight: 600, color: "var(--text)" }}>Nessun risultato</p>
                        <p style={{ margin: "var(--space-2) 0 0", fontSize: 14 }}>
                          Nessun messaggio corrisponde ai filtri selezionati.
                        </p>
                        <button type="button" className={styles.resetFilters} onClick={resetFilters}>
                          Reimposta filtri
                        </button>
                      </div>
                    ) : (
                      <ul className={styles.feedList}>
                        {filtered.map((n) => {
                          const unread = !n.readAt;
                          return (
                            <li
                              key={n.id}
                              className={`${styles.feedRow} ${unread ? styles.feedRowUnread : ""}`}
                            >
                              <div className={styles.feedIconCell}>
                                <NotifIcon type={n.type} />
                              </div>
                              <div className={styles.feedMain}>
                                <h3 className={styles.cardTitle}>{n.title}</h3>
                                {n.body ? <p className={styles.cardBody}>{n.body}</p> : null}
                                <NotifCtas n={n} />
                              </div>
                              <div className={styles.feedAside}>
                                <span
                                  className={styles.time}
                                  title={new Date(n.createdAt).toLocaleString("it-IT")}
                                >
                                  <strong style={{ fontWeight: 600, color: "var(--text)" }}>
                                    {formatRelativeTime(n.createdAt)}
                                  </strong>
                                  <span className={styles.timeDetail}>
                                    {new Date(n.createdAt).toLocaleString("it-IT", {
                                      day: "2-digit",
                                      month: "2-digit",
                                      year: "numeric",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                </span>
                                {unread ? <span className={styles.unreadTag}>Nuovo</span> : null}
                                {unread ? (
                                  <button
                                    type="button"
                                    className={styles.markBtn}
                                    disabled={markingId === n.id}
                                    onClick={() => markRead(n.id)}
                                  >
                                    {markingId === n.id ? "…" : "Segna come letta"}
                                  </button>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
