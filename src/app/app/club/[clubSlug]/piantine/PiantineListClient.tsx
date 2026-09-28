"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import type { FloorplanCapabilityState } from "@/services/floorplan-capabilities.service";
import styles from "@/modules/club/ui/club.module.css";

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
    return (
      <div className={styles.sectionStack}>
        <p className={styles.pageDesc}>Caricamento…</p>
      </div>
    );
  }

  // Empty states essenziali
  if (list.length === 0) {
    let title: string;
    if (floorplanCapabilityState === "NO_FLOORPLAN_APPROVED_WAITING_LAYOUT") title = "Richiesta approvata";
    else if (floorplanCapabilityState === "NO_FLOORPLAN_PENDING") title = "Richiesta in revisione";
    else if (floorplanCapabilityState === "NO_FLOORPLAN_REJECTED") title = "Richiesta non approvata";
    else if (floorplanCapabilityState === "FLOORPLAN_EXISTS") title = "Nessuna piantina";
    else title = "Nessuna piantina";

    return (
      <div className={styles.sectionStack}>
        <div className={styles.emptyBox}>
          <p className={styles.emptyTitle}>{title}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.sectionStack}>
      {error ? (
        <p style={{ color: "#f8b4b4", fontSize: 13, marginBottom: "var(--space-3)" }}>{error}</p>
      ) : null}

      <ul className={styles.piantineList}>
        {list.map((fp) => (
          <li key={fp.id} className={styles.piantineCard}>
            <div className={styles.piantineCardBody}>
              <span className={styles.piantineCardName}>{fp.name}</span>
              <span className={styles.piantineCardMeta}>
                {fp.locationName ?? fp.locationId} · v{fp.version} · {fp.width}×{fp.height}
              </span>
            </div>
            {canManage ? (
              <Link href={`/app/club/${clubSlug}/piantine/${fp.id}`} className={styles.pageCta}>
                Apri
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
