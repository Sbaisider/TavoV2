"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import styles from "./notificationBell.module.css";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  readAt: string | null;
  createdAt: string;
};

const POLL_INTERVAL_MS = 30000;

function timeAgo(iso: string): string {
  try {
    const then = new Date(iso).getTime();
    const now = Date.now();
    const diffSec = Math.max(0, Math.floor((now - then) / 1000));
    if (diffSec < 60) return "ora";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} min fa`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `${diffH} h fa`;
    const diffD = Math.floor(diffH / 24);
    if (diffD < 7) return `${diffD} g fa`;
    return new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "2-digit" });
  } catch {
    return "";
  }
}

function IconBell() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M10 20a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  /* Polling unread count ogni 30s — pausa in background */
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;

    async function pollCount() {
      try {
        const res = await fetch("/api/me/notifications/unread-count", { credentials: "include", cache: "no-store" });
        if (!res.ok) return;
        const j = (await res.json()) as { ok: boolean; data?: { count: number } };
        if (cancelled) return;
        if (j.ok && j.data) setCount(j.data.count);
      } catch {
        /* ignora — header non deve mai rompersi */
      }
    }

    function start() {
      if (timer) return;
      pollCount();
      timer = setInterval(pollCount, POLL_INTERVAL_MS);
    }
    function stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    }
    function onVisibility() {
      if (document.visibilityState === "visible") start();
      else stop();
    }

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  /* Carica le notifiche al primo open */
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    fetch("/api/me/notifications", { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j?.ok && j?.data?.notifications) {
          setItems((j.data.notifications as NotificationItem[]).slice(0, 8));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  /* Click fuori = chiudi */
  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function handleMarkAllRead() {
    if (markingAll || count === 0) return;
    setMarkingAll(true);
    try {
      const res = await fetch("/api/me/notifications/mark-all-read", {
        method: "POST",
        credentials: "include",
      });
      if (res.ok) {
        setCount(0);
        setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
      }
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div ref={rootRef} className={styles.root}>
      <button
        type="button"
        className={styles.trigger}
        onClick={() => setOpen((o) => !o)}
        aria-label={count > 0 ? `Notifiche (${count} non lette)` : "Notifiche"}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <IconBell />
        {count > 0 ? <span className={styles.badge} aria-hidden /> : null}
      </button>

      {open ? (
        <div className={styles.panel} role="dialog" aria-label="Notifiche recenti">
          <div className={styles.panelHead}>
            <div className={styles.panelTitle}>
              Notifiche
              {count > 0 ? <span className={styles.countTag}>{count}</span> : null}
            </div>
            <button
              type="button"
              className={styles.markAll}
              onClick={handleMarkAllRead}
              disabled={count === 0 || markingAll}
            >
              {markingAll ? "…" : "Segna tutte come lette"}
            </button>
          </div>

          <div className={styles.list}>
            {loading ? (
              <div className={styles.empty}>Caricamento…</div>
            ) : items.length === 0 ? (
              <div className={styles.empty}>Nessuna notifica al momento.</div>
            ) : (
              items.map((n) => (
                <Link
                  key={n.id}
                  href="/app/notifiche"
                  className={`${styles.item} ${n.readAt ? "" : styles.itemUnread}`}
                  onClick={() => setOpen(false)}
                >
                  <span className={styles.itemDot} aria-hidden />
                  <span className={styles.itemBody}>
                    <span className={styles.itemTitle}>{n.title}</span>
                    {n.body ? <span className={styles.itemDesc}>{n.body}</span> : null}
                    <span className={styles.itemMeta}>{timeAgo(n.createdAt)}</span>
                  </span>
                </Link>
              ))
            )}
          </div>

          <Link href="/app/notifiche" className={styles.footerLink} onClick={() => setOpen(false)}>
            Vedi tutte le notifiche
          </Link>
        </div>
      ) : null}
    </div>
  );
}
