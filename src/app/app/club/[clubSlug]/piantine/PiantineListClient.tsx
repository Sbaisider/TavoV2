"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import type { FloorplanCapabilityState } from "@/services/floorplan-capabilities.service";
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
  floorplanCapabilityState: FloorplanCapabilityState;
};

export function PiantineListClient({ clubSlug, canManage, floorplanCapabilityState }: Props) {
  const [list, setList] = useState<FloorplanRow[]>([]);
  const [loading, setLoading] = useState(true);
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

  if (loading) {
    return <p className={styles.pageDesc}>Caricamento…</p>;
  }

  if (list.length === 0) {
    if (floorplanCapabilityState === "NO_FLOORPLAN_APPROVED_WAITING_LAYOUT") {
      return (
        <div className={styles.clubInfoNotice}>
          <h2 className={styles.clubInfoNoticeTitle}>Richiesta approvata</h2>
          <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
            La richiesta della piantina è stata approvata, ma il layout non è ancora stato assegnato a questa
            location dal platform admin. Appena verrà assegnato, potrai usare la configurazione tavoli collegata
            alla piantina.
          </p>
          <p className={styles.clubInfoNoticeNote}>Al momento non devi fare nulla da questa sezione.</p>
        </div>
      );
    }
    if (floorplanCapabilityState === "NO_FLOORPLAN_PENDING") {
      return (
        <div className={styles.clubInfoNotice}>
          <h2 className={styles.clubInfoNoticeTitle}>Richiesta in revisione</h2>
          <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
            La richiesta di piantina è in valutazione. Appena sarà gestita, compariranno qui le piantine assegnate
            alle sedi.
          </p>
        </div>
      );
    }
    if (floorplanCapabilityState === "NO_FLOORPLAN_REJECTED") {
      return (
        <div className={styles.clubInfoNotice}>
          <h2 className={styles.clubInfoNoticeTitle}>Richiesta non approvata</h2>
          <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
            L&apos;ultima richiesta di piantina non è stata approvata. Contatta il supporto Tavò per i passi
            successivi.
          </p>
        </div>
      );
    }
    if (floorplanCapabilityState === "FLOORPLAN_EXISTS") {
      return (
        <p className={styles.pageDesc}>
          Nessuna piantina in questo elenco. Se hai appena ricevuto un&apos;assegnazione, aggiorna la pagina. In
          caso di dubbio, verifica anche la sezione Sedi.
        </p>
      );
    }
    return (
      <div className={styles.sectionStack}>
        <p className={styles.pageDesc}>
          Nessuna piantina in elenco. Puoi inviare una richiesta dalla sezione{" "}
          <Link href={`/app/club/${clubSlug}/layout-request`} className="nav-link">
            Richiesta piantina
          </Link>
          ; dopo l&apos;approvazione il team Tavò assegnerà la piantina alla sede. Nel frattempo puoi
          preparare i tavoli dalla pagina `Tavoli` (vista tabellare).
        </p>
      </div>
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
                  Vedi piantina
                </Link>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
