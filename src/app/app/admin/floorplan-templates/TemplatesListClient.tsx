"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import styles from "../admin.module.css";

type Template = { id: string; name: string; status: string; canvasW: number; canvasH: number };

export function TemplatesListClient() {
  const [list, setList] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetch("/api/admin/floorplan-templates", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && Array.isArray(d.data)) setList(d.data);
      })
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <p className={styles.pageDesc}>Caricamento…</p>;
  if (list.length === 0) {
    return (
      <p className={styles.pageDesc} style={{ marginTop: "var(--space-4)" }}>
        Nessun template. Crea il primo con &quot;Nuovo template&quot;.
      </p>
    );
  }
  return (
    <div className={styles.tableWrap} style={{ marginTop: "var(--space-4)" }}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Stato</th>
            <th>Canvas</th>
            <th>Azioni</th>
          </tr>
        </thead>
        <tbody>
          {list.map((t) => (
            <tr key={t.id}>
              <td>{t.name}</td>
              <td>{t.status}</td>
              <td>{t.canvasW} × {t.canvasH}</td>
              <td>
                <Link href={`/app/admin/floorplan-templates/${t.id}/edit`} className="btn small">
                  Modifica
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
