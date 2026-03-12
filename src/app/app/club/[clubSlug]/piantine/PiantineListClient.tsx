"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import styles from "../../club.module.css";

type FloorplanRow = {
  id: string;
  name: string;
  locationId: string;
  locationName?: string;
  version: string;
  width: number;
  height: number;
  isActive: boolean;
};

type Props = {
  clubSlug: string;
  canManage: boolean;
};

export function PiantineListClient({ clubSlug, canManage }: Props) {
  const [list, setList] = useState<FloorplanRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/club/${encodeURIComponent(clubSlug)}/floorplans`, { credentials: "same-origin" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && Array.isArray(d.data)) setList(d.data);
        else setList([]);
      })
      .catch(() => setList([]))
      .finally(() => setLoading(false));
  }, [clubSlug]);

  async function handleDuplicate(floorplanId: string) {
    setError(null);
    setDuplicatingId(floorplanId);
    try {
      const res = await fetch(
        `/api/club/${encodeURIComponent(clubSlug)}/floorplans/${encodeURIComponent(floorplanId)}/duplicate`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", credentials: "same-origin" }
      );
      const data = await res.json();
      if (data?.ok && data?.data?.floorplan) {
        const created = data.data.floorplan as FloorplanRow;
        const locationName = list.find((fp) => fp.locationId === created.locationId)?.locationName;
        setList((prev) => [{ ...created, locationName }, ...prev]);
      } else {
        setError(data?.error?.message ?? data?.error ?? "Errore duplicazione");
      }
    } finally {
      setDuplicatingId(null);
    }
  }

  if (loading) {
    return <p className={styles.pageDesc}>Caricamento…</p>;
  }

  if (list.length === 0) {
    return (
      <p className={styles.pageDesc}>
        Nessuna piantina. Richiedi una piantina dalla sezione &quot;Richiesta piantina&quot; oppure creane una da Sedi.
      </p>
    );
  }

  return (
    <div className={styles.sectionStack}>
      {error && (
        <p style={{ color: "var(--error, #f87171)", fontSize: 14 }}>{error}</p>
      )}
      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {list.map((fp) => (
          <li
            key={fp.id}
            style={{
              padding: "var(--space-3)",
              background: "var(--surface)",
              borderRadius: "var(--r-m)",
              marginBottom: "var(--space-2)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "var(--space-3)",
            }}
          >
            <div style={{ flex: "1 1 200px" }}>
              <strong>{fp.name}</strong> (v{fp.version}) — {fp.width}×{fp.height}
              <br />
              <span style={{ color: "var(--muted)", fontSize: 14 }}>
                Sede: {fp.locationName ?? fp.locationId}
              </span>
            </div>
            {canManage && (
              <div style={{ display: "flex", gap: "var(--space-2)" }}>
                <Link
                  href={`/app/club/${clubSlug}/piantine/${fp.id}`}
                  className="btn primary small"
                >
                  Apri editor
                </Link>
                <button
                  type="button"
                  className="btn small"
                  disabled={duplicatingId === fp.id}
                  onClick={() => handleDuplicate(fp.id)}
                >
                  {duplicatingId === fp.id ? "Duplicazione…" : "Duplica"}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
