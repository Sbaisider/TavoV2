"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../../club.module.css";
import { LiveFloorplanView } from "@/components/floor-plan/LiveFloorplanView";
import type { LiveMapReservation } from "@/components/floor-plan/liveReservationOverlays";
import type { LiveRow } from "@/lib/live-row";
import { SERATA_LIVE_SYNC, SERATA_RESERVATIONS_SYNC, type SerataSyncDetail } from "@/lib/serata-sync-events";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable, EventExtraTable } from "@/db/schema";

type Props = {
  clubSlug: string;
  eventId: string;
  eventLocationId: string | null;
  floorplan: { id: string; width: number; height: number } | null;
  floorplanObjects: FloorplanObject[];
  floorplanTables: VenueTable[];
  initialLiveRows: LiveRow[];
  eventExtraTables: EventExtraTable[];
  unplacedVenueTables: VenueTable[];
  canEditLive: boolean;
  canManageReservations?: boolean;
  /** Snapshot SSR prenotazioni (layer runtime mappa; aggiornato da refetch / sync). */
  initialVenueReservations: LiveMapReservation[];
};

export function SerataLiveMap({
  clubSlug,
  eventId,
  eventLocationId,
  floorplan,
  floorplanObjects,
  floorplanTables,
  initialLiveRows,
  eventExtraTables,
  unplacedVenueTables,
  canEditLive,
  canManageReservations = false,
  initialVenueReservations,
}: Props) {
  const router = useRouter();
  const [liveRows, setLiveRows] = useState<LiveRow[]>(initialLiveRows);
  const [venueReservations, setVenueReservations] = useState<LiveMapReservation[]>(initialVenueReservations);
  const [pauseLivePolling, setPauseLivePolling] = useState(false);

  useEffect(() => {
    setLiveRows(initialLiveRows);
  }, [initialLiveRows]);

  useEffect(() => {
    setVenueReservations(initialVenueReservations);
  }, [initialVenueReservations]);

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
    router.refresh();
    window.dispatchEvent(
      new CustomEvent<SerataSyncDetail>(SERATA_RESERVATIONS_SYNC, { detail: { eventId } })
    );
  };

  const refetchVenueReservations = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/club/${encodeURIComponent(clubSlug)}/reservations?eventId=${encodeURIComponent(eventId)}`,
        { credentials: "same-origin" }
      );
      const data = await res.json();
      if (!data?.ok || !Array.isArray(data?.data?.reservations)) return;
      const list = data.data.reservations as Array<Record<string, unknown>>;
      setVenueReservations(
        list.map((r) => {
          const matter = r.operationalMatter;
          const op =
            matter === "ACTIVE" || matter === "CANCELLED" || matter === "HISTORICAL"
              ? matter
              : "HISTORICAL";
          return {
            id: String(r.id),
            venueTableId: String(r.venueTableId),
            guestName: r.guestName != null ? String(r.guestName) : null,
            pax: typeof r.pax === "number" && Number.isFinite(r.pax) ? r.pax : 0,
            status: String(r.status ?? ""),
            operationalMatter: op,
          };
        })
      );
    } catch {
      /* ignore */
    }
  }, [clubSlug, eventId]);

  useEffect(() => {
    async function refetchLive() {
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
    }
    const onLiveSync = (e: Event) => {
      const ce = e as CustomEvent<SerataSyncDetail>;
      if (ce.detail?.eventId !== eventId) return;
      void refetchLive();
      void refetchVenueReservations();
    };
    window.addEventListener(SERATA_LIVE_SYNC, onLiveSync);
    return () => window.removeEventListener(SERATA_LIVE_SYNC, onLiveSync);
  }, [clubSlug, eventId, refetchVenueReservations]);

  useEffect(() => {
    const onReservationsSync = (e: Event) => {
      const ce = e as CustomEvent<SerataSyncDetail>;
      if (ce.detail?.eventId !== eventId) return;
      void refetchVenueReservations();
    };
    window.addEventListener(SERATA_RESERVATIONS_SYNC, onReservationsSync);
    return () => window.removeEventListener(SERATA_RESERVATIONS_SYNC, onReservationsSync);
  }, [eventId, refetchVenueReservations]);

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
      await refetchVenueReservations();
    }, 12_000);
    return () => clearInterval(t);
  }, [eventId, clubSlug, refetchVenueReservations]);

  if (floorplan && eventLocationId) {
    return (
      <section style={{ marginTop: "var(--space-8)" }} aria-labelledby="serata-piantina-heading">
        <h2 id="serata-piantina-heading" className={styles.cardTitle} style={{ marginBottom: "var(--space-3)", fontSize: "1.1rem" }}>
          Piantina serata
        </h2>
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
          canManageReservations={canManageReservations}
          structureOnly={false}
          onLiveUpdated={handleLiveUpdated}
          onExtraMapChanged={() => router.refresh()}
          onLiveEditPanelOpenChange={setPauseLivePolling}
          venueReservations={venueReservations}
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
