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
        setError(payload?.error?.message ?? "Caricamento piantine non riuscito");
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
    if (!confirm(`Eliminare la piantina "${row.name}"?`)) return;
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
        setError(payload?.error?.message ?? "Eliminazione piantina non riuscita");
        return;
      }
      setSuccess(`Piantina eliminata: ${row.name}`);
      await load();
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return <p className={styles.pageDesc}>Caricamento…</p>;
  }

  if (rows.length === 0) {
    return (
      <div className={styles.tableWrap}>
        <p className={styles.emptyState}>Nessuna piantina ancora creata.</p>
      </div>
    );
  }

  return (
    <>
      {error && (
        <p style={{ color: "#f8b4b4", fontSize: 13, marginBottom: "var(--space-3)" }} role="alert">
          {error}
        </p>
      )}
      {success && (
        <p style={{ color: "#86efac", fontSize: 13, marginBottom: "var(--space-3)" }} role="status">
          {success}
        </p>
      )}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Creata</th>
              <th>Aggiornata</th>
              <th className={styles.thActions}>Azioni</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className={styles.tdStrong}>{row.name}</td>
                <td className={styles.tdMuted}>{new Date(row.createdAt).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" })}</td>
                <td className={styles.tdMuted}>{new Date(row.updatedAt).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" })}</td>
                <td>
                  <div className={styles.rowActions}>
                    <Link
                      href={`/app/admin/floorplan-editor?layoutId=${encodeURIComponent(row.id)}`}
                      className={styles.btnGhost}
                    >
                      Apri
                    </Link>
                    <button
                      type="button"
                      className={styles.btnReject}
                      disabled={deletingId === row.id}
                      onClick={() => void onDelete(row)}
                    >
                      {deletingId === row.id ? "…" : "Elimina"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
