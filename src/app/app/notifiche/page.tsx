"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import appStyles from "../app.module.css";
import styles from "./notifiche.module.css";
import { BackLink } from "../BackLink";

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  /** JSON grezzo del meta (es. clubSlug per il deep-link). Può essere null. */
  metaJson: string | null;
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

/* ===== Icone filtro stato (Tutte / Non letti / Letti) ===== */

function IconAll() {
  // Tutte = lista completa
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M8 6h13M8 12h13M8 18h13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="4" cy="6" r="1.4" fill="currentColor" />
      <circle cx="4" cy="12" r="1.4" fill="currentColor" />
      <circle cx="4" cy="18" r="1.4" fill="currentColor" />
    </svg>
  );
}

function IconUnreadDot() {
  // Non letti = dot accent ben visibile
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="4.5" fill="currentColor" />
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.4" opacity="0.45" />
    </svg>
  );
}

function IconReadCheck() {
  // Letti = doppia spunta
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M2 13l4 4 8-8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 17l1.5 1.5L22 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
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

/**
 * Destinazione in-app al click sulla notifica (mirror best-effort degli `url` che i
 * service passano a createNotification). La riga in-app NON persiste l'url — si ricava
 * dal `type`, oppure dal `meta_json` quando serve un contesto specifico (es.
 * `event_order_new` → slug del club per il deep-link alla vista cambusa). `event_opened`
 * non porta lo slug nel meta ⇒ ripiega sull'elenco club. Tipi non mappati ⇒ "/app".
 */
const URL_BY_TYPE: Record<string, string> = {
  affiliation_approved: "/app",
  affiliation_rejected: "/app",
  pr_entry_approved: "/app/personal/liste",
  pr_entry_rejected: "/app/personal/liste",
  event_opened: "/app/club",
  event_order_done: "/app",
  password_changed: "/app/account/sicurezza",
  login_new_device: "/app/account/sicurezza",
  security_alert: "/app/account/sicurezza",
};

/** Estrae `clubSlug` dal meta_json della notifica, se presente e valido. */
function readClubSlug(metaJson: string | null): string | null {
  if (!metaJson) return null;
  try {
    const m = JSON.parse(metaJson) as Record<string, unknown>;
    return typeof m.clubSlug === "string" && m.clubSlug ? m.clubSlug : null;
  } catch {
    return null;
  }
}

function urlForNotification(n: Pick<Notification, "type" | "metaJson">): string {
  // Nuovo ordine → deep-link alla vista cambusa del club (slug dal meta). Fallback "/app".
  if (n.type === "event_order_new") {
    const slug = readClubSlug(n.metaJson);
    return slug ? `/app/club/${slug}/cambusa/ordini-serata` : "/app";
  }
  return URL_BY_TYPE[n.type] ?? "/app";
}

export default function NotifichePage() {
  const [list, setList] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [readFilter, setReadFilter] = useState<ReadFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateSingle, setDateSingle] = useState("");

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
    // Singola data: mostra solo le notifiche di quel giorno (intera giornata locale).
    const fromTs = dateSingle ? parseLocalDateStart(dateSingle) : null;
    const toTs = dateSingle ? localDayEndTs(dateSingle) : null;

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
  }, [list, readFilter, searchQuery, dateSingle]);

  function resetFilters() {
    setReadFilter("all");
    setSearchQuery("");
    setDateSingle("");
  }

  /** Apertura notifica: segna come letta in modo ottimistico (fire-and-forget) e naviga via <Link>. */
  function markReadSilently(id: string) {
    setList((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n)));
    void fetch("/api/me/notifications/read", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => {});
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
            <BackLink className={styles.backSpacing} />

            <div className={styles.inbox}>
              <header className={styles.inboxHeader}>
                <div className={styles.inboxHeaderMain}>
                  <h1 className={styles.title}>Centro notifiche</h1>
                </div>
                {!loading && unreadCount > 0 ? (
                  <div className={styles.inboxHeaderAside}>
                    <span className={styles.badgeUnread}>
                      {unreadCount === 1 ? "1 non letto" : `${unreadCount} non letti`}
                    </span>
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
                      {/* Riga 1: Cerca (largo) + Stato (segmenti) sulla stessa linea */}
                      <div className={styles.filterTopRow}>
                        <div className={styles.searchCell}>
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
                        <div className={styles.statusCell}>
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
                              className={`${styles.segment} ${styles.segmentIcon} ${readFilter === "all" ? styles.segmentActive : ""}`}
                              aria-pressed={readFilter === "all"}
                              onClick={() => setReadFilter("all")}
                              aria-label="Tutte"
                              title="Tutte"
                            >
                              <IconAll />
                            </button>
                            <button
                              type="button"
                              className={`${styles.segment} ${styles.segmentIcon} ${readFilter === "unread" ? styles.segmentActive : ""}`}
                              aria-pressed={readFilter === "unread"}
                              onClick={() => setReadFilter("unread")}
                              aria-label="Non letti"
                              title="Non letti"
                            >
                              <IconUnreadDot />
                            </button>
                            <button
                              type="button"
                              className={`${styles.segment} ${styles.segmentIcon} ${readFilter === "read" ? styles.segmentActive : ""}`}
                              aria-pressed={readFilter === "read"}
                              onClick={() => setReadFilter("read")}
                              aria-label="Letti"
                              title="Letti"
                            >
                              <IconReadCheck />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Riga 2: Data (singolo input) */}
                      <div className={`${styles.filterRow} ${styles.filterRowFull}`}>
                        <label className={styles.filterLabel} htmlFor="notif-date">
                          Data
                        </label>
                        <input
                          id="notif-date"
                          type="date"
                          className={styles.dateInput}
                          value={dateSingle}
                          onChange={(e) => setDateSingle(e.target.value)}
                        />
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
                                <h3 className={styles.cardTitle}>
                                  <Link
                                    href={urlForNotification(n)}
                                    className={styles.titleLink}
                                    onClick={() => {
                                      if (unread) markReadSilently(n.id);
                                    }}
                                  >
                                    {n.title}
                                  </Link>
                                </h3>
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
