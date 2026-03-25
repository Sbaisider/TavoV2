"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import styles from "../admin.module.css";

type LayoutRow = {
  id: string;
  tenantId: string;
  version: number;
  status: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

export function FloorplansListClient() {
  const searchParams = useSearchParams();
  const [tenantId, setTenantId] = useState("");
  const [layouts, setLayouts] = useState<LayoutRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const tid = searchParams.get("tenantId")?.trim();
    if (tid) setTenantId(tid);
  }, [searchParams]);

  async function loadLayouts() {
    const tid = tenantId.trim();
    if (!tid) {
      setError("Inserisci l'ID del tenant.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/floorplans?tenantId=${encodeURIComponent(tid)}`, {
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.data)) {
        setLayouts(data.data);
      } else {
        setError(data?.error?.message ?? data?.error ?? "Errore nel caricamento");
        setLayouts([]);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.sectionStack}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
        <input
          type="text"
          className={styles.fieldInput}
          placeholder="ID tenant"
          value={tenantId}
          onChange={(e) => setTenantId(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && loadLayouts()}
          style={{ maxWidth: 280 }}
        />
        <button type="button" className="btn primary" onClick={loadLayouts} disabled={loading}>
          {loading ? "Caricamento…" : "Carica layout"}
        </button>
      </div>
      {error && (
        <p className={styles.pageDesc} style={{ color: "var(--error, #f87171)" }}>
          {error}
        </p>
      )}
      {layouts.length > 0 && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Versione</th>
                <th>Stato</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {layouts.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td>{row.version}</td>
                  <td>{row.status}</td>
                  <td>
                    {row.status === "draft" && (
                      <Link href={`/app/admin/floorplans/${row.id}/edit`} className="btn small">
                        Modifica
                      </Link>
                    )}
                    {row.status !== "draft" && <span className={styles.pageDesc}>—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && layouts.length === 0 && tenantId.trim() && !error && (
        <p className={styles.pageDesc}>Nessun layout per questo tenant.</p>
      )}
    </div>
  );
}
