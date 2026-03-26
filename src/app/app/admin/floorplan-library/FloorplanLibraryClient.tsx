"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import styles from "../admin.module.css";

type LayoutRow = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

export function FloorplanLibraryClient() {
  const [rows, setRows] = useState<LayoutRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/global-floorplan-layouts", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const payload = (await res.json()) as {
        ok?: boolean;
        data?: LayoutRow[];
        error?: { message?: string };
      };
      if (!res.ok || !payload?.ok) {
        setError(payload?.error?.message ?? "Caricamento libreria layout non riuscito");
        return;
      }
      setRows(payload.data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onDelete = async (row: LayoutRow) => {
    if (!confirm(`Eliminare il layout globale "${row.name}"?`)) return;
    setDeletingId(row.id);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/admin/global-floorplan-layouts/${encodeURIComponent(row.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const payload = (await res.json()) as {
        ok?: boolean;
        error?: { message?: string };
      };
      if (!res.ok || !payload?.ok) {
        setError(payload?.error?.message ?? "Eliminazione layout non riuscita");
        return;
      }
      setSuccess(`Layout eliminato: ${row.name}`);
      await load();
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className={styles.dashboardCard} style={{ marginTop: "var(--space-6)" }}>
      <div className={styles.dashboardCardTitle}>Libreria globale</div>
      <p className={styles.dashboardCardDesc}>
        Layout salvati in <code>global_floorplan_layouts</code>. Nessuna materializzazione runtime in questa pagina.
      </p>

      {loading && (
        <p className={styles.pageDesc} style={{ marginTop: "var(--space-4)" }}>
          Caricamento...
        </p>
      )}
      {!loading && rows.length === 0 && (
        <p className={styles.pageDesc} style={{ marginTop: "var(--space-4)" }}>
          Nessun layout globale disponibile.
        </p>
      )}

      {rows.length > 0 && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Nome</th>
                <th>ID</th>
                <th>Creato</th>
                <th>Aggiornato</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td>
                    <code style={{ fontSize: 12 }}>{row.id}</code>
                  </td>
                  <td>{new Date(row.createdAt).toLocaleString("it-IT")}</td>
                  <td>{new Date(row.updatedAt).toLocaleString("it-IT")}</td>
                  <td>
                    <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                      <Link href={`/app/admin/floorplan-editor?layoutId=${encodeURIComponent(row.id)}`} className="btn small">
                        Apri / Modifica
                      </Link>
                      <button
                        type="button"
                        className="btn small"
                        disabled={deletingId === row.id}
                        onClick={() => void onDelete(row)}
                      >
                        {deletingId === row.id ? "Elimino..." : "Elimina"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {error && (
        <p className={styles.pageDesc} style={{ color: "var(--error, #f87171)", marginTop: "var(--space-4)" }} role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className={styles.pageDesc} style={{ color: "var(--success, #34d399)", marginTop: "var(--space-4)" }} role="status">
          {success}
        </p>
      )}
    </section>
  );
}
