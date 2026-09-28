"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { AuditLogPage } from "@/services/audit-log.service";

/**
 * Viewer audit log (F8 I.4): tabella read-only con filtri azione/entità e
 * paginazione. Dati iniziali SSR, cambi filtro/pagina via fetch.
 */

const cellStyle = { padding: "var(--space-3) var(--space-4)" } as const;

const selectStyle = {
  background: "var(--bg-elev)",
  color: "var(--text)",
  border: "1px solid var(--line)",
  borderRadius: "var(--r-s)",
  padding: "var(--space-2) var(--space-3)",
  fontSize: 13,
} as const;

/** "pr_entry.approved" → "pr entry approved" (leggibile, niente mapping manuale). */
function humanize(s: string): string {
  return s.replace(/[._]/g, " ");
}

function formatMeta(metaJson: string | null): string {
  if (!metaJson || metaJson === "{}") return "—";
  try {
    const obj = JSON.parse(metaJson) as Record<string, unknown>;
    const parts = Object.entries(obj).map(([k, v]) => `${k}: ${String(v)}`);
    return parts.length > 0 ? parts.join(" · ") : "—";
  } catch {
    return metaJson;
  }
}

export function AuditClient({
  clubSlug,
  initialData,
}: {
  clubSlug: string;
  initialData: AuditLogPage;
}) {
  const [data, setData] = useState<AuditLogPage>(initialData);
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // `actor` è il valore visibile nell'input; `actorQuery` è quello debounced
  // usato per la fetch (evita una chiamata per ogni tasto premuto).
  const [actor, setActor] = useState("");
  const [actorQuery, setActorQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  // Debounce ~300ms del testo operatore.
  useEffect(() => {
    const t = setTimeout(() => {
      setActorQuery(actor.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [actor]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (action) qs.set("action", action);
      if (entityType) qs.set("entityType", entityType);
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      if (actorQuery) qs.set("actor", actorQuery);
      qs.set("page", String(page));
      const res = await fetch(`/api/club/${clubSlug}/audit-log?${qs.toString()}`, {
        credentials: "include",
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && json.data) {
        setData(json.data as AuditLogPage);
      }
    } finally {
      setLoading(false);
    }
  }, [clubSlug, action, entityType, from, to, actorQuery, page]);

  // Primo render: dati SSR già in mano, niente fetch. Dal primo cambio
  // filtro/pagina in poi si passa all'API. `load` è ricreata a ogni cambio
  // di action/entityType/page, quindi basta come unica dipendenza.
  const firstRenderRef = useRef(true);
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    void load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-3)",
          marginBottom: "var(--space-4)",
          flexWrap: "wrap",
        }}
      >
        <select
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          aria-label="Filtro azione"
          style={selectStyle}
        >
          <option value="">Tutte le azioni</option>
          {data.actions.map((a) => (
            <option key={a} value={a}>
              {humanize(a)}
            </option>
          ))}
        </select>
        <select
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          aria-label="Filtro tipo entità"
          style={selectStyle}
        >
          <option value="">Tutte le entità</option>
          {data.entityTypes.map((t) => (
            <option key={t} value={t}>
              {humanize(t)}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
          aria-label="Da data"
          style={selectStyle}
        />
        <input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
          aria-label="A data"
          style={selectStyle}
        />
        <input
          type="text"
          value={actor}
          onChange={(e) => setActor(e.target.value)}
          placeholder="Cerca operatore"
          aria-label="Cerca operatore"
          style={selectStyle}
        />
        <span className={styles.pageDesc} style={{ margin: 0 }}>
          {data.total === 1 ? "1 evento" : `${data.total} eventi`}
          {loading ? " · aggiornamento…" : ""}
        </span>
      </div>

      {data.rows.length === 0 ? (
        <p className={styles.pageDesc}>Nessun evento registrato per i filtri selezionati.</p>
      ) : (
        <div style={{ border: "1px solid var(--line)", borderRadius: "var(--r-m)", overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ background: "var(--bg-elev)", textAlign: "left" }}>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Quando</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Chi</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Azione</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Entità</th>
                <th style={{ ...cellStyle, fontWeight: 600 }}>Dettagli</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id} style={{ borderTop: "1px solid var(--line)" }}>
                  <td style={{ ...cellStyle, whiteSpace: "nowrap", color: "var(--muted)" }}>
                    {new Date(r.createdAt).toLocaleString("it-IT")}
                  </td>
                  <td style={cellStyle}>{r.actorDisplayName ?? "Sistema"}</td>
                  <td style={cellStyle}>{humanize(r.action)}</td>
                  <td style={{ ...cellStyle, color: "var(--muted)" }}>{humanize(r.entityType)}</td>
                  <td style={{ ...cellStyle, color: "var(--muted)", maxWidth: 360, overflowWrap: "anywhere" }}>
                    {formatMeta(r.metaJson)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--space-3)",
            marginTop: "var(--space-4)",
            justifyContent: "flex-end",
          }}
        >
          <button
            type="button"
            className={styles.btnSecondary}
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← Precedente
          </button>
          <span className={styles.pageDesc} style={{ margin: 0 }}>
            Pagina {data.page} di {totalPages}
          </span>
          <button
            type="button"
            className={styles.btnSecondary}
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Successiva →
          </button>
        </div>
      ) : null}
    </div>
  );
}
