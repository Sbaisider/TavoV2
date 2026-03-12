"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  readAt: string | null;
  createdAt: string;
};

export default function NotifichePage() {
  const [list, setList] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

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
    return () => { cancelled = true; };
  }, []);

  return (
    <main style={{ padding: "var(--space-8)", maxWidth: 560 }}>
      <Link href="/app" className="nav-link small" style={{ display: "inline-block", marginBottom: "var(--space-6)" }}>
        ← Torna
      </Link>
      <h1 className="h1">Notifiche</h1>
      <p className="small" style={{ marginTop: "var(--space-2)", color: "var(--muted)" }}>
        Aggiornamenti su richieste di affiliazione e altre comunicazioni.
      </p>
      {loading ? (
        <p className="small" style={{ marginTop: "var(--space-6)", color: "var(--muted)" }}>Caricamento…</p>
      ) : list.length === 0 ? (
        <p className="small" style={{ marginTop: "var(--space-6)", color: "var(--muted)" }}>
          Nessuna notifica.
        </p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, marginTop: "var(--space-6)" }}>
          {list.map((n) => (
            <li
              key={n.id}
              style={{
                padding: "var(--space-4)",
                marginBottom: "var(--space-3)",
                background: n.readAt ? "var(--surface)" : "rgba(212, 175, 55, 0.08)",
                border: "1px solid var(--line)",
                borderRadius: "var(--r-m)",
              }}
            >
              <strong className="small">{n.title}</strong>
              {n.body && <p className="small" style={{ marginTop: "var(--space-2)", color: "var(--muted)" }}>{n.body}</p>}
              <p className="small" style={{ marginTop: "var(--space-2)", fontSize: 12, color: "var(--muted)" }}>
                {new Date(n.createdAt).toLocaleString("it-IT")}
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
