"use client";

import { useState, useEffect } from "react";

type Item = {
  id: string;
  clubName: string | null;
  city: string | null;
  requestedByEmail?: string | null;
  createdAt: string;
};

export default function ConsoleAdminPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);

  function fetchList() {
    setLoading(true);
    fetch("/api/admin/affiliations/pending", { credentials: "include" })
      .then((res) => res.json())
      .then((json) => {
        if (json.ok && json.data?.items) setItems(json.data.items);
        else setItems([]);
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => fetchList(), []);

  async function handleApprove(id: string) {
    setActing(id);
    try {
      const res = await fetch(`/api/admin/affiliations/${id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });
      const json = await res.json();
      if (json.ok) fetchList();
    } finally {
      setActing(null);
    }
  }

  async function handleReject(id: string) {
    const reason = prompt("Motivo del rifiuto (opzionale):");
    if (reason === null) return;
    setActing(id);
    try {
      const res = await fetch(`/api/admin/affiliations/${id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noteFromAdmin: reason }),
        credentials: "include",
      });
      const json = await res.json();
      if (json.ok) fetchList();
    } finally {
      setActing(null);
    }
  }

  return (
    <main style={{ padding: "var(--space-6)" }}>
      <h1 className="h1">Admin Inbox</h1>
      <p className="small" style={{ marginTop: "var(--space-2)", color: "var(--muted)" }}>
        Richieste di affiliazione in attesa
      </p>
      {loading ? (
        <p className="small" style={{ marginTop: "var(--space-6)", color: "var(--muted)" }}>
          Caricamento…
        </p>
      ) : items.length === 0 ? (
        <div className="panel" style={{ padding: "var(--space-8)", marginTop: "var(--space-6)", textAlign: "center" }}>
          <p className="small" style={{ color: "var(--muted)" }}>
            Nessuna richiesta in attesa
          </p>
        </div>
      ) : (
        <div style={{ marginTop: "var(--space-6)", overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--line)" }}>
                <th style={{ textAlign: "left", padding: "var(--space-3)", fontWeight: 600 }}>Club</th>
                <th style={{ textAlign: "left", padding: "var(--space-3)", fontWeight: 600 }}>Città</th>
                <th style={{ textAlign: "left", padding: "var(--space-3)", fontWeight: 600 }}>Richiedente</th>
                <th style={{ textAlign: "left", padding: "var(--space-3)", fontWeight: 600 }}>Data</th>
                <th style={{ padding: "var(--space-3)", fontWeight: 600 }}>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} style={{ borderBottom: "1px solid var(--line)" }}>
                  <td style={{ padding: "var(--space-3)" }}>{r.clubName ?? "—"}</td>
                  <td style={{ padding: "var(--space-3)" }}>{r.city ?? "—"}</td>
                  <td style={{ padding: "var(--space-3)" }}>{r.requestedByEmail ?? "—"}</td>
                  <td style={{ padding: "var(--space-3)", color: "var(--muted)" }}>
                    {r.createdAt ? new Date(r.createdAt).toLocaleDateString("it-IT") : "—"}
                  </td>
                  <td style={{ padding: "var(--space-3)" }}>
                    <div style={{ display: "flex", gap: "var(--space-2)" }}>
                      <button
                        type="button"
                        className="btn small"
                        disabled={!!acting}
                        onClick={() => handleApprove(r.id)}
                      >
                        {acting === r.id ? "…" : "Approva"}
                      </button>
                      <button
                        type="button"
                        className="btn small"
                        disabled={!!acting}
                        onClick={() => handleReject(r.id)}
                        style={{ background: "transparent", border: "1px solid var(--line)" }}
                      >
                        Rifiuta
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
