"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../../club.module.css";
import { LiveFloorplanView } from "@/components/floor-plan/LiveFloorplanView";
import type { LiveRow } from "@/lib/live-row";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable, EventExtraTable } from "@/db/schema";
import type { FloorplanMapReadiness } from "@/services/floorplan-map-readiness.service";

type Props = {
  clubSlug: string;
  eventId: string;
  eventLocationId: string | null;
  /** Diagnostica allineamento (non blocca il rendering della piantina). */
  mapReadiness: FloorplanMapReadiness | null;
  floorplan: { id: string; width: number; height: number } | null;
  floorplanObjects: FloorplanObject[];
  floorplanTables: VenueTable[];
  initialLiveRows: LiveRow[];
  eventExtraTables: EventExtraTable[];
  unplacedVenueTables: VenueTable[];
  canEditLive: boolean;
};

export function SerataLiveMap({
  clubSlug,
  eventId,
  eventLocationId,
  mapReadiness,
  floorplan,
  floorplanObjects,
  floorplanTables,
  initialLiveRows,
  eventExtraTables,
  unplacedVenueTables,
  canEditLive,
}: Props) {
  const router = useRouter();
  const [liveRows, setLiveRows] = useState<LiveRow[]>(initialLiveRows);

  useEffect(() => {
    setLiveRows(initialLiveRows);
  }, [initialLiveRows]);

  const sortedExtraTables = [...eventExtraTables].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
  );

  const handleLiveUpdated = (row: LiveRow) => {
    setLiveRows((prev) => {
      const idx = prev.findIndex((r) =>
        row.kind === "venue"
          ? r.kind === "venue" && r.venueTableId === row.venueTableId
          : r.kind === "extra" && r.eventExtraTableId === row.eventExtraTableId
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = row;
        return next;
      }
      return [...prev, row];
    });
  };

  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/club/${encodeURIComponent(clubSlug)}/live-tables?eventId=${encodeURIComponent(eventId)}`,
          { credentials: "same-origin" }
        );
        const data = await res.json();
        if (data?.ok && data?.data?.liveRows && Array.isArray(data.data.liveRows)) {
          setLiveRows(data.data.liveRows as LiveRow[]);
        }
      } catch {
        /* ignore */
      }
    }, 12_000);
    return () => clearInterval(t);
  }, [eventId, clubSlug]);

  if (floorplan && eventLocationId) {
    const showAlignmentHint = mapReadiness && !mapReadiness.mapEnabled;
    return (
      <section style={{ marginTop: "var(--space-8)" }} aria-labelledby="serata-piantina-heading">
        <h2 id="serata-piantina-heading" className={styles.cardTitle} style={{ marginBottom: "var(--space-3)", fontSize: "1.1rem" }}>
          Piantina serata
        </h2>
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
          Layout della sede e stato live sui tavoli posizionati sulla piantina. Le prenotazioni e i tavoli dell’elenco
          sotto restano la stessa fonte dati: qui vedi overlay e dettagli operativi dove il tavolo è collegato a un
          oggetto TABLE sul disegno.
        </p>
        {showAlignmentHint ? (
          <div
            className={styles.clubInfoNotice}
            style={{ maxWidth: "48rem", marginBottom: "var(--space-4)" }}
            role="status"
            aria-live="polite"
          >
            <h3 className={styles.clubInfoNoticeTitle} style={{ fontSize: "1rem" }}>
              Allineamento piantina ↔ tavoli incompleto
            </h3>
            <p className={styles.pageDesc} style={{ marginBottom: 0 }}>
              La piantina è visibile; alcuni tavoli operativi possono non avere ancora posizione sul disegno o risultare
              solo in elenco. Completa l’allineamento (oggetti TABLE e collegamenti) per vedere tutti i tavoli sulla
              mappa e per lo stato live pieno.
            </p>
            {mapReadiness ? (
              <div style={{ marginTop: "var(--space-3)", color: "var(--muted)", fontSize: 14 }}>
                <div>Diagnostica:</div>
                <ul style={{ margin: "var(--space-2) 0 0", paddingLeft: "1.1rem" }}>
                  <li>
                    Oggetti TABLE senza tavolo collegato: {mapReadiness.tableObjectsWithoutVenueTableLinkCount}
                  </li>
                  <li>Tavoli in elenco senza posizione su piantina: {mapReadiness.unlinkedManualVenueTableCount}</li>
                  <li>{mapReadiness.reasonMessage}</li>
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
        <LiveFloorplanView
          clubSlug={clubSlug}
          eventId={eventId}
          floorplan={floorplan}
          objects={floorplanObjects}
          tables={floorplanTables}
          liveRows={liveRows}
          eventExtras={sortedExtraTables}
          unplacedVenueTables={unplacedVenueTables}
          canEditLive={canEditLive}
          structureOnly={false}
          onLiveUpdated={handleLiveUpdated}
          onExtraMapChanged={() => router.refresh()}
        />
      </section>
    );
  }

  if (!eventLocationId) {
    return (
      <section style={{ marginTop: "var(--space-8)" }} aria-labelledby="serata-piantina-heading">
        <h2 id="serata-piantina-heading" className={styles.cardTitle} style={{ marginBottom: "var(--space-3)", fontSize: "1.1rem" }}>
          Piantina serata
        </h2>
        <p className={styles.pageDesc}>
          Associa una <strong>sede</strong> a questa serata per collegare la piantina e la mappa live ai tavoli
          operativi.
        </p>
      </section>
    );
  }

  return (
    <section style={{ marginTop: "var(--space-8)" }} aria-labelledby="serata-piantina-heading">
      <h2 id="serata-piantina-heading" className={styles.cardTitle} style={{ marginBottom: "var(--space-3)", fontSize: "1.1rem" }}>
        Piantina serata
      </h2>
      <p className={styles.pageDesc}>
        Non è stata trovata una piantina attiva per la sede di questa serata. Configura la piantina dalla sezione Sedi
        del club.
      </p>
    </section>
  );
}
