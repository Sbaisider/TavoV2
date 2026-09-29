"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { LiveFloorplanView } from "@/components/floor-plan/LiveFloorplanView";
import { TableOrdersListModal } from "@/components/orders/TableOrdersListModal";
import type { LiveMapReservation } from "@/components/floor-plan/liveReservationOverlays";
import type { UnifiedVenueReservationPayload } from "@/components/floor-plan/UnifiedVenueTableModal";
import type { LiveRow } from "@/lib/live-row";
import { SERATA_LIVE_SYNC, SERATA_RESERVATIONS_SYNC, type SerataSyncDetail } from "@/lib/serata-sync-events";
import { isSerataStreamFresh } from "@/lib/serata-stream-status";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable } from "@/db/schema";

/** TS-2.3 (F2): una stanza = una piantina attiva della sede, col suo canvas. */
export type SerataRoom = {
  floorplan: { id: string; name: string; width: number; height: number };
  objects: FloorplanObject[];
  tables: VenueTable[];
};

type Props = {
  clubSlug: string;
  eventId: string;
  eventLocationId: string | null;
  /** Stanze con canvas pronto; con più di una compare il selettore stanza. */
  rooms: SerataRoom[];
  initialLiveRows: LiveRow[];
  liveEventVenueTables: VenueTable[];
  unplacedVenueTables: VenueTable[];
  canEditLive: boolean;
  canManageReservations?: boolean;
  /** Snapshot SSR prenotazioni (layer runtime mappa; aggiornato da refetch / sync). */
  initialVenueReservations: LiveMapReservation[];
  /** Stesso payload del modale lista: modifica prenotazione da piantina con campi allineati. */
  initialVenueReservationsFull: UnifiedVenueReservationPayload[];
  locationZoneNames: string[];
  zoneConfigHint: string | null;
  serataIsOpen: boolean;
};

function liveMapErrorMessage(err: unknown, fallback: string): string {
  if (typeof err === "object" && err !== null && "message" in err) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === "string" && m) return m;
  }
  if (typeof err === "string" && err) return err;
  return fallback;
}

function mapApiRecordToModalPayload(r: Record<string, unknown>): UnifiedVenueReservationPayload {
  const integ = r.integrityState;
  const updatedAt =
    typeof r.updatedAt === "string" && r.updatedAt.trim() ? r.updatedAt : "";
  return {
    id: String(r.id),
    venueTableId: String(r.venueTableId),
    guestName: r.guestName != null ? String(r.guestName) : null,
    pax: typeof r.pax === "number" && Number.isFinite(r.pax) ? r.pax : 0,
    notes: r.notes != null ? String(r.notes) : null,
    prName: r.prName != null ? String(r.prName) : null,
    zone: r.zone != null ? String(r.zone) : null,
    paxPaymentJson: r.paxPaymentJson != null ? String(r.paxPaymentJson) : null,
    paxPricesJson: r.paxPricesJson != null ? String(r.paxPricesJson) : null,
    paxPaidJson: r.paxPaidJson != null ? String(r.paxPaidJson) : null,
    status: String(r.status ?? ""),
    integrityState: integ === "VALID" || integ === "INVALID" ? integ : undefined,
    integrityIssues: Array.isArray(r.integrityIssues) ? r.integrityIssues.map(String) : [],
    operationalMatter:
      r.operationalMatter === "ACTIVE" || r.operationalMatter === "CANCELLED" || r.operationalMatter === "HISTORICAL"
        ? r.operationalMatter
        : undefined,
    updatedAt,
  };
}

export function SerataLiveMap({
  clubSlug,
  eventId,
  eventLocationId,
  rooms,
  initialLiveRows,
  liveEventVenueTables,
  unplacedVenueTables,
  canEditLive,
  canManageReservations = false,
  initialVenueReservations,
  initialVenueReservationsFull,
  locationZoneNames,
  zoneConfigHint,
  serataIsOpen,
}: Props) {
  const router = useRouter();
  // TS-2.3 (F2): stanza selezionata; con una sola stanza il selettore non compare.
  const [activeRoomId, setActiveRoomId] = useState<string | null>(rooms[0]?.floorplan.id ?? null);
  const activeRoom = rooms.find((r) => r.floorplan.id === activeRoomId) ?? rooms[0] ?? null;
  const floorplan = activeRoom?.floorplan ?? null;
  const floorplanObjects = activeRoom?.objects ?? [];
  const floorplanTables = activeRoom?.tables ?? [];
  const [orderComposerReservationId, setOrderComposerReservationId] = useState<string | null>(null);
  const [liveRows, setLiveRows] = useState<LiveRow[]>(initialLiveRows);
  const [venueReservations, setVenueReservations] = useState<LiveMapReservation[]>(initialVenueReservations);
  const [venueReservationsFull, setVenueReservationsFull] =
    useState<UnifiedVenueReservationPayload[]>(initialVenueReservationsFull);
  const [pauseLivePolling, setPauseLivePolling] = useState(false);
  const [showAddExtra, setShowAddExtra] = useState(false);
  const [extraName, setExtraName] = useState("");
  const [extraCapacity, setExtraCapacity] = useState("");
  const [extraZone, setExtraZone] = useState("");
  const [addingExtra, setAddingExtra] = useState(false);
  const [addExtraError, setAddExtraError] = useState<string | null>(null);

  async function handleCreateExtraTable(e: React.FormEvent) {
    e.preventDefault();
    if (!extraName.trim()) return;
    setAddExtraError(null);
    setAddingExtra(true);
    try {
      const capNum = extraCapacity.trim() === "" ? null : Number(extraCapacity);
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/live-tables`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          name: extraName.trim(),
          ...(capNum != null && Number.isFinite(capNum) ? { capacity: Math.max(0, Math.round(capNum)) } : {}),
          zone: extraZone.trim() || null,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok) {
        setExtraName("");
        setExtraCapacity("");
        setExtraZone("");
        setShowAddExtra(false);
        router.refresh();
        window.dispatchEvent(
          new CustomEvent<SerataSyncDetail>(SERATA_LIVE_SYNC, { detail: { eventId } })
        );
        return;
      }
      setAddExtraError(liveMapErrorMessage(data?.error, "Creazione tavolo extra non riuscita"));
    } finally {
      setAddingExtra(false);
    }
  }

  useEffect(() => {
    setLiveRows(initialLiveRows);
  }, [initialLiveRows]);

  useEffect(() => {
    setVenueReservations(initialVenueReservations);
  }, [initialVenueReservations]);

  useEffect(() => {
    setVenueReservationsFull(initialVenueReservationsFull);
  }, [initialVenueReservationsFull]);

  const sortedLiveEventVenueTables = [...liveEventVenueTables].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      (a.name ?? "").localeCompare(b.name ?? "", "it") ||
      a.code.localeCompare(b.code, "it")
  );

  const handleLiveUpdated = (row: LiveRow) => {
    setLiveRows((prev) => {
      const idx = prev.findIndex((r) => r.venueTableId === row.venueTableId);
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

  const handleVenueReservationSaved = useCallback((row: UnifiedVenueReservationPayload) => {
    setVenueReservationsFull((prev) => {
      const i = prev.findIndex((r) => r.id === row.id);
      if (i < 0) return [...prev, row];
      const next = [...prev];
      next[i] = { ...next[i], ...row };
      return next;
    });
  }, []);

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
      setVenueReservationsFull(list.map(mapApiRecordToModalPayload));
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
      // Watchdog: con lo stream SSE vivo (B.9) gli aggiornamenti arrivano push, niente polling.
      if (isSerataStreamFresh(eventId)) return;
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
      <>
        {orderComposerReservationId ? (() => {
          const r = venueReservationsFull.find((x) => x.id === orderComposerReservationId);
          const tbl =
            rooms.flatMap((room) => room.tables).find((t) => t.id === r?.venueTableId) ??
            liveEventVenueTables.find((t) => t.id === r?.venueTableId) ??
            unplacedVenueTables.find((t) => t.id === r?.venueTableId);
          const guest = r?.guestName?.trim();
          const tableLabel = `Tavolo ${tbl?.code ?? "—"}${guest ? ` · ${guest}` : ""}`;
          return (
            <TableOrdersListModal
              open
              onClose={() => setOrderComposerReservationId(null)}
              clubSlug={clubSlug}
              eventId={eventId}
              reservationId={orderComposerReservationId}
              tableLabel={tableLabel}
              serataIsOpen={serataIsOpen}
              eventLocationId={eventLocationId}
              onChange={() => router.refresh()}
            />
          );
        })() : null}
        <section style={{ marginTop: "var(--space-8)" }} aria-labelledby="serata-piantina-heading">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "var(--space-3)",
              marginBottom: "var(--space-4)",
            }}
          >
            <h2 id="serata-piantina-heading" className={styles.cardTitle} style={{ margin: 0, fontSize: "1.1rem" }}>
              Piantina serata
            </h2>
            {canEditLive ? (
              <button
                type="button"
                className={styles.pageCta}
                onClick={() => setShowAddExtra((v) => !v)}
                aria-expanded={showAddExtra}
              >
                <span aria-hidden style={{ fontSize: 16, lineHeight: 1, fontWeight: 700 }}>
                  {showAddExtra ? "−" : "＋"}
                </span>
                <span>{showAddExtra ? "Annulla" : "Tavolo extra"}</span>
              </button>
            ) : null}
          </div>
          {rooms.length > 1 ? (
            <div
              role="tablist"
              aria-label="Stanze della serata"
              data-testid="serata-room-tabs"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "var(--space-2)",
                marginBottom: "var(--space-4)",
              }}
            >
              {rooms.map((room) => {
                const selected = room.floorplan.id === (activeRoom?.floorplan.id ?? null);
                return (
                  <button
                    key={room.floorplan.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-testid="serata-room-tab"
                    className={selected ? styles.pageCta : styles.btnGhost}
                    onClick={() => setActiveRoomId(room.floorplan.id)}
                  >
                    {room.floorplan.name}
                  </button>
                );
              })}
            </div>
          ) : null}
          {showAddExtra && canEditLive ? (
            <form
              onSubmit={handleCreateExtraTable}
              className={styles.formStack}
              style={{
                maxWidth: "28rem",
                marginBottom: "var(--space-5)",
                padding: "var(--space-4)",
                border: "1px solid var(--line)",
                borderRadius: "var(--r-m)",
                background: "var(--surface)",
              }}
            >
              <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>
                Tavolo aggiuntivo solo per questa serata (non entra nel catalogo). Comparirà fra i tavoli extra da
                posizionare sulla mappa.
              </p>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="extra-table-name">
                  Nome / etichetta
                </label>
                <input
                  id="extra-table-name"
                  className={styles.fieldInput}
                  value={extraName}
                  onChange={(e) => setExtraName(e.target.value)}
                  placeholder="es. Extra 1"
                  required
                  autoFocus
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="extra-table-capacity">
                  Capienza (opzionale)
                </label>
                <input
                  id="extra-table-capacity"
                  className={styles.fieldInput}
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={extraCapacity}
                  onChange={(e) => setExtraCapacity(e.target.value)}
                  placeholder="es. 6"
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="extra-table-zone">
                  Zona (opzionale)
                </label>
                <input
                  id="extra-table-zone"
                  className={styles.fieldInput}
                  value={extraZone}
                  onChange={(e) => setExtraZone(e.target.value)}
                  placeholder="es. Privé"
                />
              </div>
              {addExtraError && (
                <p style={{ color: "#f8b4b4", fontSize: 13, margin: 0 }}>{addExtraError}</p>
              )}
              <div style={{ display: "flex", gap: "var(--space-2)" }}>
                <button type="submit" className={styles.pageCta} disabled={addingExtra}>
                  {addingExtra ? "…" : "Crea tavolo extra"}
                </button>
                <button
                  type="button"
                  className={styles.btnGhost}
                  onClick={() => {
                    setShowAddExtra(false);
                    setExtraName("");
                    setExtraCapacity("");
                    setExtraZone("");
                    setAddExtraError(null);
                  }}
                  disabled={addingExtra}
                >
                  Annulla
                </button>
              </div>
            </form>
          ) : null}
          <LiveFloorplanView
            clubSlug={clubSlug}
            eventId={eventId}
            floorplan={floorplan}
            objects={floorplanObjects}
            tables={floorplanTables}
            liveRows={liveRows}
            liveEventVenueTables={sortedLiveEventVenueTables}
            unplacedVenueTables={unplacedVenueTables}
            canEditLive={canEditLive}
            canManageReservations={canManageReservations}
            structureOnly={false}
            onLiveUpdated={handleLiveUpdated}
            onExtraMapChanged={() => router.refresh()}
            onLiveEditPanelOpenChange={setPauseLivePolling}
            venueReservations={venueReservations}
            venueReservationsFull={venueReservationsFull}
            onVenueReservationSaved={handleVenueReservationSaved}
            locationZoneNames={locationZoneNames}
            zoneConfigHint={zoneConfigHint}
            serataIsOpen={serataIsOpen}
            onOpenOrderComposer={(rid) => setOrderComposerReservationId(rid)}
          />
        </section>
      </>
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
