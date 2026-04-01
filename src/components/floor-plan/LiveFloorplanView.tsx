"use client";

/**
 * Floorplan: live serata o struttura (`structureOnly`).
 * Live serata: piantina strutturale invariata; i tavoli sede sulla mappa sono solo quelli con prenotazione operativa,
 * disegnati come blocchi runtime (coordinate `event_table_live.map_canvas_*`), draggabili, senza overlay testo prenotazione.
 * Extra serata: coordinate su `event_extra_tables`. Non si modificano `floorplan_objects`.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable, EventExtraTable } from "@/db/schema";
import { LiveTableEditPanel, type LiveRow } from "./LiveTableEditPanel";
import { StructuralFloorplanObjectSvg } from "./StructuralFloorplanObjectSvg";
import { computeLiveFloorplanViewBoxWithDiagnostics } from "./floorplanContentBounds";
import { buildVenueTableByFloorplanObjectId } from "@/lib/venue-floorplan-link";
import {
  clampRectToSerataZones,
  listSerataPlacementZones,
  pickInitialPositionInZones,
} from "@/lib/serata-floorplan-zones";
import {
  groupReservationsByVenueTableId,
  reservationEligibleForMapOverlay,
  type LiveMapReservation,
} from "./liveReservationOverlays";

function clientToSvgUser(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const out = pt.matrixTransform(ctm.inverse());
  return { x: out.x, y: out.y };
}

export type { LiveRow };

type Props = {
  clubSlug: string;
  eventId: string | null;
  floorplan: { id: string; width: number; height: number };
  objects: FloorplanObject[];
  tables: VenueTable[];
  liveRows: LiveRow[];
  /** Righe complete `event_extra_tables` (nome + geometria overlay mappa serata). */
  eventExtras: EventExtraTable[];
  /**
   * Tavoli operativi della sede senza `floorplanObjectId` (es. creati solo da elenco).
   * Mostrati in un layer separato sotto la mappa; non crea oggetti piantina.
   */
  unplacedVenueTables?: VenueTable[];
  canEditLive: boolean;
  /** Creazione prenotazione da tavolo sede libero (stessi ruoli del form tavoli). */
  canManageReservations?: boolean;
  structureOnly?: boolean;
  onLiveUpdated?: (row: LiveRow) => void;
  /** Dopo PATCH posizione extra sulla mappa (drag o pannello). */
  onExtraMapChanged?: () => void;
  /** True mentre il modale modifica tavolo è aperto (es. per sospendere polling live nel parent). */
  onLiveEditPanelOpenChange?: (open: boolean) => void;
  /** Prenotazioni serata: quali `venue_table_id` hanno overlay runtime (operationalMatter ACTIVE). */
  venueReservations?: LiveMapReservation[];
};

const STATUS_COLORS: Record<"FREE" | "RESERVED" | "ACTIVE", string> = {
  FREE: "rgba(34, 197, 94, 0.4)",
  RESERVED: "rgba(245, 158, 11, 0.5)",
  ACTIVE: "rgba(212, 175, 55, 0.5)",
};

/** Chip «tavoli senza posizione»: stesso significato della mappa (FREE / RESERVED / ACTIVE). */
const UNPLACED_CHIP_STYLE: Record<
  "FREE" | "RESERVED" | "ACTIVE",
  { background: string; border: string; label: string; sub: string }
> = {
  FREE: {
    background: "linear-gradient(165deg, rgba(6, 78, 59, 0.85) 0%, rgba(4, 47, 46, 0.92) 100%)",
    border: "rgba(52, 211, 153, 0.42)",
    label: "#ecfdf5",
    sub: "rgba(209, 250, 229, 0.82)",
  },
  RESERVED: {
    background: "linear-gradient(165deg, rgba(154, 52, 18, 0.88) 0%, rgba(91, 33, 14, 0.94) 100%)",
    border: "rgba(251, 146, 60, 0.48)",
    label: "#fff7ed",
    sub: "rgba(255, 237, 213, 0.82)",
  },
  ACTIVE: {
    background: "linear-gradient(165deg, rgba(113, 63, 18, 0.9) 0%, rgba(69, 26, 3, 0.95) 100%)",
    border: "rgba(250, 204, 21, 0.5)",
    label: "#fefce8",
    sub: "rgba(254, 249, 195, 0.88)",
  },
};

const STRUCTURE_FILL = "rgba(148, 163, 184, 0.22)";

function extraHasMapPlacement(et: EventExtraTable): boolean {
  return (
    et.mapCanvasX != null &&
    et.mapCanvasY != null &&
    et.mapCanvasW != null &&
    et.mapCanvasH != null
  );
}

type Selection =
  | { kind: "venue"; venueTableId: string }
  | { kind: "extra"; eventExtraTableId: string }
  | null;

type MapDragState =
  | {
      target: "extra";
      id: string;
      startUserX: number;
      startUserY: number;
      originX: number;
      originY: number;
      w: number;
      h: number;
    }
  | {
      target: "venue";
      venueTableId: string;
      startUserX: number;
      startUserY: number;
      originX: number;
      originY: number;
      w: number;
      h: number;
      rot: number;
    };

type DragPreviewState =
  | { target: "extra"; id: string; x: number; y: number }
  | { target: "venue"; venueTableId: string; x: number; y: number };

export function LiveFloorplanView({
  clubSlug,
  eventId,
  floorplan,
  objects,
  tables,
  liveRows,
  eventExtras,
  unplacedVenueTables = [],
  canEditLive,
  canManageReservations = false,
  structureOnly = false,
  onLiveUpdated,
  onExtraMapChanged,
  onLiveEditPanelOpenChange,
  venueReservations = [],
}: Props) {
  const interactiveLive = canEditLive && !structureOnly;
  const svgRef = useRef<SVGSVGElement | null>(null);

  const venueTableById = useMemo(() => {
    const m = new Map<string, VenueTable>();
    for (const t of tables) m.set(t.id, t);
    for (const t of unplacedVenueTables) m.set(t.id, t);
    return m;
  }, [tables, unplacedVenueTables]);

  const sortedUnplacedVenueTables = useMemo(
    () =>
      [...unplacedVenueTables].sort(
        (a, b) =>
          a.sortOrder - b.sortOrder || a.code.localeCompare(b.code, "it", { numeric: true })
      ),
    [unplacedVenueTables]
  );

  const [selection, setSelection] = useState<Selection>(null);
  const [mapPortalReady, setMapPortalReady] = useState(false);
  const [mapDrag, setMapDrag] = useState<MapDragState | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);
  const dragCommitRef = useRef<DragPreviewState | null>(null);
  const venueMapSeedAttemptedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (structureOnly) setSelection(null);
  }, [structureOnly]);

  useEffect(() => {
    setMapPortalReady(true);
  }, []);

  useEffect(() => {
    if (!selection) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [selection]);

  useEffect(() => {
    if (!selection) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelection(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection]);

  /** FK diretta + fallback etichetta TABLE↔codice/nome (`buildVenueTableByFloorplanObjectId`). */
  const tableByObjectId = useMemo(
    () => buildVenueTableByFloorplanObjectId(tables, floorplan.id, objects),
    [tables, floorplan.id, objects]
  );
  const liveByVenueTableId = useMemo(
    () =>
      new Map(
        liveRows.filter((r) => r.kind === "venue" && r.venueTableId).map((r) => [r.venueTableId!, r])
      ),
    [liveRows]
  );
  const liveByExtraId = new Map(
    liveRows.filter((r) => r.kind === "extra" && r.eventExtraTableId).map((r) => [r.eventExtraTableId!, r])
  );

  const floorplanTableObjects = useMemo(
    () => objects.filter((o) => tableByObjectId.has(o.id)),
    [objects, tableByObjectId]
  );

  const structuralLayerObjects = useMemo(() => {
    if (structureOnly) return objects.filter((o) => !tableByObjectId.has(o.id));
    if (eventId) return objects.filter((o) => !(o.type === "TABLE" && tableByObjectId.has(o.id)));
    return objects.filter((o) => !tableByObjectId.has(o.id));
  }, [structureOnly, eventId, objects, tableByObjectId]);

  const operationalByVenueTableId = useMemo(() => {
    if (structureOnly || !eventId) return new Map<string, LiveMapReservation[]>();
    const filtered = venueReservations.filter(reservationEligibleForMapOverlay);
    return groupReservationsByVenueTableId(filtered);
  }, [structureOnly, eventId, venueReservations]);

  const reservedVenueTableIdsSorted = useMemo(
    () => [...operationalByVenueTableId.keys()].sort((a, b) => a.localeCompare(b)),
    [operationalByVenueTableId]
  );

  const objectById = useMemo(() => new Map(objects.map((o) => [o.id, o])), [objects]);

  const placementZones = useMemo(
    () => listSerataPlacementZones(structuralLayerObjects, floorplan.width, floorplan.height),
    [structuralLayerObjects, floorplan.width, floorplan.height]
  );

  const resolvedRuntimeVenueRects = useMemo(() => {
    if (structureOnly || !eventId) return [];
    return reservedVenueTableIdsSorted.map((vid, idx) => {
      const live = liveByVenueTableId.get(vid);
      const vt = venueTableById.get(vid);
      const fo = vt?.floorplanObjectId ? objectById.get(vt.floorplanObjectId) : undefined;
      const w = live?.mapCanvasW ?? fo?.width ?? 72;
      const h = live?.mapCanvasH ?? fo?.height ?? 40;
      const rot = live?.mapCanvasRotation ?? fo?.rotation ?? 0;
      let x: number;
      let y: number;
      if (live?.mapCanvasX != null && live?.mapCanvasY != null) {
        x = live.mapCanvasX;
        y = live.mapCanvasY;
      } else {
        const p = pickInitialPositionInZones(placementZones, idx, w, h);
        x = p.x;
        y = p.y;
      }
      if (dragPreview?.target === "venue" && dragPreview.venueTableId === vid) {
        x = dragPreview.x;
        y = dragPreview.y;
      }
      return { vid, x, y, w, h, rot };
    });
  }, [
    structureOnly,
    eventId,
    reservedVenueTableIdsSorted,
    liveByVenueTableId,
    venueTableById,
    objectById,
    placementZones,
    dragPreview,
  ]);

  useEffect(() => {
    const s = venueMapSeedAttemptedRef.current;
    for (const k of [...s]) {
      if (!reservedVenueTableIdsSorted.includes(k)) s.delete(k);
    }
  }, [reservedVenueTableIdsSorted]);

  useEffect(() => {
    if (!interactiveLive || !eventId || structureOnly) return;
    for (let i = 0; i < reservedVenueTableIdsSorted.length; i++) {
      const vid = reservedVenueTableIdsSorted[i]!;
      const live = liveByVenueTableId.get(vid);
      if (!live?.id) continue;
      if (live.mapCanvasX != null && live.mapCanvasY != null) continue;
      if (venueMapSeedAttemptedRef.current.has(vid)) continue;
      venueMapSeedAttemptedRef.current.add(vid);
      const vt = venueTableById.get(vid);
      const fo = vt?.floorplanObjectId ? objectById.get(vt.floorplanObjectId) : undefined;
      const w = live.mapCanvasW ?? fo?.width ?? 72;
      const h = live.mapCanvasH ?? fo?.height ?? 40;
      const rot = live.mapCanvasRotation ?? fo?.rotation ?? 0;
      const { x, y } = pickInitialPositionInZones(placementZones, i, w, h);
      void (async () => {
        try {
          const res = await fetch(
            `/api/club/${encodeURIComponent(clubSlug)}/live-tables/${encodeURIComponent(vid)}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                eventId,
                mapCanvasX: Math.round(x),
                mapCanvasY: Math.round(y),
                mapCanvasW: w,
                mapCanvasH: h,
                mapCanvasRotation: rot,
              }),
              credentials: "same-origin",
            }
          );
          const data = (await res.json()) as { ok?: boolean; data?: LiveRow };
          if (data?.ok && data?.data) onLiveUpdated?.(data.data);
        } catch {
          venueMapSeedAttemptedRef.current.delete(vid);
        }
      })();
    }
  }, [
    interactiveLive,
    eventId,
    structureOnly,
    reservedVenueTableIdsSorted,
    liveByVenueTableId,
    venueTableById,
    objectById,
    placementZones,
    clubSlug,
    onLiveUpdated,
  ]);

  const getLiveForVenueTable = useCallback(
    (venueTableId: string, tableUiLabel: string): LiveRow => {
      const row = liveByVenueTableId.get(venueTableId);
      if (row) return row;
      return {
        id: "",
        kind: "venue",
        venueTableId,
        eventExtraTableId: null,
        displayCode: tableUiLabel,
        liveStatus: "FREE",
        peopleCount: 0,
        payersCount: 0,
        paymentSummary: null,
        prName: null,
        notes: null,
        guestName: null,
      };
    },
    [liveByVenueTableId]
  );

  const extraRowsForUi: LiveRow[] = eventExtras.map((et) => {
    const row = liveByExtraId.get(et.id);
    if (row) return row;
    return {
      id: "",
      kind: "extra" as const,
      venueTableId: null,
      eventExtraTableId: et.id,
      displayCode: et.name,
      liveStatus: "FREE",
      peopleCount: 0,
      payersCount: 0,
      paymentSummary: null,
      prName: null,
      notes: null,
      guestName: null,
    };
  });

  const extrasWithoutMap = eventExtras.filter((et) => !extraHasMapPlacement(et));
  const extrasOnMap = eventExtras.filter((et) => extraHasMapPlacement(et));

  const { viewBox, viewBoxDiagnostics } = useMemo(() => {
    if (structureOnly || !eventId) {
      const { viewBox: vb, diagnostics } = computeLiveFloorplanViewBoxWithDiagnostics({
        docWidth: floorplan.width,
        docHeight: floorplan.height,
        otherObjects: structuralLayerObjects,
        tableObjects: floorplanTableObjects,
        extrasOnMap,
        tableLocalOverflowBelow: () => 0,
      });
      return { viewBox: vb, viewBoxDiagnostics: diagnostics };
    }
    const { viewBox: vb, diagnostics } = computeLiveFloorplanViewBoxWithDiagnostics({
      docWidth: floorplan.width,
      docHeight: floorplan.height,
      otherObjects: structuralLayerObjects,
      tableObjects: [],
      extrasOnMap,
      tableLocalOverflowBelow: () => 0,
      runtimeVenueRects: resolvedRuntimeVenueRects.map((r) => ({
        x: r.x,
        y: r.y,
        width: r.w,
        height: r.h,
        rotation: r.rot,
      })),
    });
    return { viewBox: vb, viewBoxDiagnostics: diagnostics };
  }, [
    structureOnly,
    eventId,
    floorplan.width,
    floorplan.height,
    structuralLayerObjects,
    floorplanTableObjects,
    extrasOnMap,
    resolvedRuntimeVenueRects,
  ]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    console.info("[LiveFloorplanView] viewBox crop — valori effettivi", {
      docWidth: floorplan.width,
      docHeight: floorplan.height,
      "viewBox.minX": viewBox.minX,
      "viewBox.minY": viewBox.minY,
      "viewBox.width": viewBox.width,
      "viewBox.height": viewBox.height,
      diagnostics: viewBoxDiagnostics,
    });
  }, [floorplan.width, floorplan.height, viewBox, viewBoxDiagnostics]);

  useEffect(() => {
    if (!mapDrag) return;
    const svg = svgRef.current;
    const onMove = (e: PointerEvent) => {
      if (!svg) return;
      const cur = clientToSvgUser(svg, e.clientX, e.clientY);
      let nx = mapDrag.originX + (cur.x - mapDrag.startUserX);
      let ny = mapDrag.originY + (cur.y - mapDrag.startUserY);
      if (mapDrag.target === "venue") {
        const z = clampRectToSerataZones(nx, ny, mapDrag.w, mapDrag.h, placementZones);
        nx = z.x;
        ny = z.y;
      }
      nx = Math.max(0, Math.min(floorplan.width - mapDrag.w, nx));
      ny = Math.max(0, Math.min(floorplan.height - mapDrag.h, ny));
      const next: DragPreviewState =
        mapDrag.target === "extra"
          ? { target: "extra", id: mapDrag.id, x: nx, y: ny }
          : { target: "venue", venueTableId: mapDrag.venueTableId, x: nx, y: ny };
      dragCommitRef.current = next;
      setDragPreview(next);
    };
    const onUp = async () => {
      const preview = dragCommitRef.current;
      const dragSnap = mapDrag;
      dragCommitRef.current = null;
      setMapDrag(null);
      setDragPreview(null);
      if (!preview || !interactiveLive || !eventId) return;
      try {
        if (preview.target === "extra") {
          const res = await fetch(
            `/api/club/${encodeURIComponent(clubSlug)}/event-extra-tables/${encodeURIComponent(preview.id)}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                mapCanvasX: Math.round(preview.x),
                mapCanvasY: Math.round(preview.y),
              }),
              credentials: "same-origin",
            }
          );
          if (res.ok) onExtraMapChanged?.();
          return;
        }
        if (dragSnap?.target !== "venue") return;
        const res = await fetch(
          `/api/club/${encodeURIComponent(clubSlug)}/live-tables/${encodeURIComponent(preview.venueTableId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              eventId,
              mapCanvasX: Math.round(preview.x),
              mapCanvasY: Math.round(preview.y),
              mapCanvasW: dragSnap.w,
              mapCanvasH: dragSnap.h,
              mapCanvasRotation: dragSnap.rot,
            }),
            credentials: "same-origin",
          }
        );
        const data = (await res.json()) as { ok?: boolean; data?: LiveRow };
        if (data?.ok && data?.data) onLiveUpdated?.(data.data);
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [
    mapDrag,
    floorplan.width,
    floorplan.height,
    clubSlug,
    interactiveLive,
    eventId,
    onExtraMapChanged,
    onLiveUpdated,
    placementZones,
  ]);

  const selectedLive: LiveRow | null =
    selection?.kind === "venue"
      ? (() => {
          const vt = venueTableById.get(selection.venueTableId);
          if (!vt) return null;
          return getLiveForVenueTable(vt.id, vt.code);
        })()
      : selection?.kind === "extra"
        ? extraRowsForUi.find((r) => r.eventExtraTableId === selection.eventExtraTableId) ?? null
        : null;

  const selectedExtraRecord: EventExtraTable | null =
    selection?.kind === "extra"
      ? eventExtras.find((e) => e.id === selection.eventExtraTableId) ?? null
      : null;

  const showLiveEditPanel = interactiveLive && Boolean(eventId) && selectedLive != null;

  useEffect(() => {
    onLiveEditPanelOpenChange?.(showLiveEditPanel);
  }, [showLiveEditPanel, onLiveEditPanelOpenChange]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-4)",
          flexWrap: "wrap",
        }}
      >
        {!structureOnly ? (
          <div
            className="small"
            style={{
              display: "flex",
              gap: "var(--space-4)",
              alignItems: "center",
              color: "var(--muted)",
            }}
            aria-label="Legenda stato tavoli"
          >
            <span style={{ fontWeight: 600, color: "var(--text)" }}>Stato:</span>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 4,
                  background: STATUS_COLORS.FREE,
                  border: "1px solid var(--line)",
                }}
              />
              Libero
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 4,
                  background: STATUS_COLORS.RESERVED,
                  border: "1px solid var(--line)",
                }}
              />
              Prenotato
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 4,
                  background: STATUS_COLORS.ACTIVE,
                  border: "1px solid var(--line)",
                }}
              />
              Occupato
            </span>
          </div>
        ) : (
          <span className="small" style={{ color: "var(--muted)" }}>
            Configurazione tavoli sulla piantina: posizione e codice. Capacità e zona sono nell’elenco struttura della
            pagina; i riquadri usano un colore neutro (solo layout, non indicatori operativi).
          </span>
        )}
      </div>

      <div
        style={{
          width: "100%",
          maxHeight: "min(75vh, 920px)",
          overflow: "hidden",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: "var(--r-m)",
          lineHeight: 0,
        }}
      >
        <svg
          ref={svgRef}
          viewBox={`${viewBox.minX} ${viewBox.minY} ${viewBox.width} ${viewBox.height}`}
          width="100%"
          style={{
            display: "block",
            width: "100%",
            height: "auto",
            maxHeight: "min(75vh, 920px)",
          }}
          preserveAspectRatio="xMidYMid meet"
        >
          <rect
            x={viewBox.minX}
            y={viewBox.minY}
            width={viewBox.width}
            height={viewBox.height}
            fill="#1a1d2e"
            stroke="var(--line)"
            strokeWidth={1}
          />
          {structuralLayerObjects.map((o) => (
            <StructuralFloorplanObjectSvg key={o.id} o={o} />
          ))}
          {(structureOnly || !eventId) &&
            floorplanTableObjects.map((o) => {
              const vt = tableByObjectId.get(o.id)!;
              const live = getLiveForVenueTable(vt.id, vt.code);
              const isSelected =
                !structureOnly && selection?.kind === "venue" && selection.venueTableId === vt.id;
              const fill = structureOnly ? STRUCTURE_FILL : STATUS_COLORS[live.liveStatus];
              const stroke = isSelected ? "var(--accent)" : "var(--line)";
              const structureTitleParts = [
                `Tavolo ${vt.code}`,
                vt.capacity != null ? `capacità ${vt.capacity}` : null,
                vt.zone?.trim() ? `zona ${vt.zone.trim()}` : null,
              ].filter(Boolean);
              const structureTitle = structureTitleParts.join(" · ");
              return (
                <g
                  key={o.id}
                  transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation})`}
                  style={{ cursor: interactiveLive ? "pointer" : "default" }}
                  onClick={() => interactiveLive && setSelection({ kind: "venue", venueTableId: vt.id })}
                  role={interactiveLive ? "button" : undefined}
                  aria-label={
                    structureOnly
                      ? structureTitle
                      : `Tavolo ${vt.code}, ${live.liveStatus}`
                  }
                  {...(structureOnly ? { title: structureTitle } : {})}
                  tabIndex={interactiveLive ? 0 : undefined}
                  onKeyDown={(e) => {
                    if (interactiveLive && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      setSelection({ kind: "venue", venueTableId: vt.id });
                    }
                  }}
                >
                  <rect
                    x={0}
                    y={0}
                    width={o.width}
                    height={o.height}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected ? 2 : 1}
                  />
                  <text x={4} y={o.height / 2 + 4} fill="var(--text)" fontSize={12}>
                    {vt.code}
                  </text>
                </g>
              );
            })}
          {!structureOnly &&
            eventId &&
            resolvedRuntimeVenueRects.map((r) => {
              const vt = venueTableById.get(r.vid);
              if (!vt) return null;
              const live = getLiveForVenueTable(vt.id, vt.code);
              const isSelected = selection?.kind === "venue" && selection.venueTableId === vt.id;
              const stroke = isSelected ? "var(--accent)" : "var(--line)";
              return (
                <g
                  key={`venue-runtime-${r.vid}`}
                  transform={`translate(${r.x}, ${r.y}) rotate(${r.rot})`}
                  style={{ cursor: interactiveLive ? "grab" : "default" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (interactiveLive) setSelection({ kind: "venue", venueTableId: vt.id });
                  }}
                  onPointerDown={(e) => {
                    if (!interactiveLive) return;
                    e.stopPropagation();
                    (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
                    const svg = svgRef.current;
                    const su = svg ? clientToSvgUser(svg, e.clientX, e.clientY) : { x: r.x, y: r.y };
                    const start = { target: "venue" as const, venueTableId: r.vid, x: r.x, y: r.y };
                    dragCommitRef.current = start;
                    setMapDrag({
                      target: "venue",
                      venueTableId: r.vid,
                      startUserX: su.x,
                      startUserY: su.y,
                      originX: r.x,
                      originY: r.y,
                      w: r.w,
                      h: r.h,
                      rot: r.rot,
                    });
                    setDragPreview(start);
                  }}
                  role="button"
                  aria-label={`Tavolo ${vt.code}, ${live.liveStatus}`}
                >
                  <rect
                    x={0}
                    y={0}
                    width={r.w}
                    height={r.h}
                    fill={STATUS_COLORS[live.liveStatus]}
                    stroke={stroke}
                    strokeWidth={isSelected ? 2 : 1}
                  />
                  <text x={4} y={Math.min(r.h / 2 + 4, r.h - 2)} fill="var(--text)" fontSize={12}>
                    {vt.code}
                  </text>
                </g>
              );
            })}
          {!structureOnly &&
            interactiveLive &&
            extrasOnMap.map((et) => {
              const live = liveByExtraId.get(et.id) ?? extraRowsForUi.find((r) => r.eventExtraTableId === et.id)!;
              const px =
                dragPreview?.target === "extra" && dragPreview.id === et.id
                  ? dragPreview.x
                  : (et.mapCanvasX as number);
              const py =
                dragPreview?.target === "extra" && dragPreview.id === et.id
                  ? dragPreview.y
                  : (et.mapCanvasY as number);
              const w = et.mapCanvasW as number;
              const h = et.mapCanvasH as number;
              const rot = et.mapCanvasRotation ?? 0;
              const isSel =
                selection?.kind === "extra" && selection.eventExtraTableId === et.id;
              const stroke = isSel ? "var(--accent)" : "var(--line)";
              return (
                <g
                  key={`extra-${et.id}`}
                  transform={`translate(${px}, ${py}) rotate(${rot})`}
                  style={{ cursor: interactiveLive ? "grab" : "default" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (interactiveLive) setSelection({ kind: "extra", eventExtraTableId: et.id });
                  }}
                  onPointerDown={(e) => {
                    if (!interactiveLive) return;
                    e.stopPropagation();
                    (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
                    const svg = svgRef.current;
                    const su = svg ? clientToSvgUser(svg, e.clientX, e.clientY) : { x: px, y: py };
                    const start: DragPreviewState = { target: "extra", id: et.id, x: px, y: py };
                    dragCommitRef.current = start;
                    setMapDrag({
                      target: "extra",
                      id: et.id,
                      startUserX: su.x,
                      startUserY: su.y,
                      originX: px,
                      originY: py,
                      w,
                      h,
                    });
                    setDragPreview(start);
                  }}
                  role="button"
                  aria-label={`Tavolo extra ${et.name}, ${live.liveStatus}`}
                >
                  <rect
                    x={0}
                    y={0}
                    width={w}
                    height={h}
                    fill={STATUS_COLORS[live.liveStatus]}
                    stroke={stroke}
                    strokeWidth={isSel ? 2 : 1}
                    strokeDasharray="6 3"
                  />
                  <text x={4} y={Math.min(h / 2 + 4, h - 2)} fill="var(--text)" fontSize={11}>
                    {et.name.length > 18 ? `${et.name.slice(0, 16)}…` : et.name}
                  </text>
                </g>
              );
            })}
        </svg>
      </div>

      {!structureOnly && sortedUnplacedVenueTables.length > 0 && (
        <div style={{ marginTop: "var(--space-4)" }}>
          <h3 className="small" style={{ marginBottom: "var(--space-2)", color: "var(--muted)" }}>
            Tavoli della sede senza posizione sulla piantina
          </h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
            {sortedUnplacedVenueTables.map((t) => {
              const live = liveByVenueTableId.get(t.id);
              const status = live?.liveStatus ?? "FREE";
              const chip = UNPLACED_CHIP_STYLE[status];
              const isSel = selection?.kind === "venue" && selection.venueTableId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  className="btn small"
                  onClick={() => {
                    if (interactiveLive && eventId) setSelection({ kind: "venue", venueTableId: t.id });
                  }}
                  disabled={!interactiveLive || !eventId}
                  style={{
                    borderStyle: "dashed",
                    borderColor: isSel ? "var(--accent)" : chip.border,
                    background: chip.background,
                    color: chip.label,
                    boxShadow: isSel ? "0 0 0 1px color-mix(in srgb, var(--accent) 65%, transparent)" : undefined,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{t.code}</span>
                  {t.name ? (
                    <span style={{ marginLeft: 6, color: chip.sub }}>— {t.name}</span>
                  ) : null}
                  <span style={{ marginLeft: 8, color: chip.sub, fontSize: 12 }}>{status}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!structureOnly && interactiveLive && eventId && extrasWithoutMap.length > 0 && (
        <div>
          <h3 className="small" style={{ marginBottom: "var(--space-2)", color: "var(--muted)" }}>
            Tavoli extra senza posizione su mappa (clic per modificare; imposta coordinate nel pannello)
          </h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
            {extrasWithoutMap.map((et) => {
              const row = extraRowsForUi.find((r) => r.eventExtraTableId === et.id);
              if (!row?.eventExtraTableId) return null;
              const eid = row.eventExtraTableId;
              const isSel = selection?.kind === "extra" && selection.eventExtraTableId === eid;
              return (
                <button
                  key={eid}
                  type="button"
                  className="btn small"
                  onClick={() => setSelection({ kind: "extra", eventExtraTableId: eid })}
                  style={{
                    borderColor: isSel ? "var(--accent)" : undefined,
                    background: isSel ? "var(--surface)" : undefined,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{row.displayCode}</span>
                  <span style={{ marginLeft: 8, color: "var(--muted)" }}>{row.liveStatus}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mapPortalReady &&
        showLiveEditPanel &&
        eventId &&
        selectedLive &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="live-table-edit-heading"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 1000,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "var(--space-4)",
              background: "rgba(0, 0, 0, 0.55)",
              boxSizing: "border-box",
            }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSelection(null);
            }}
          >
            <div
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: "min(36rem, 100%)",
                maxHeight: "min(90vh, 720px)",
                overflowY: "auto",
              }}
            >
              <LiveTableEditPanel
                clubSlug={clubSlug}
                eventId={eventId}
                live={selectedLive}
                extraTableForMap={selectedExtraRecord}
                canManageReservations={canManageReservations}
                onExtraMapChanged={onExtraMapChanged}
                onClose={() => setSelection(null)}
                onSaved={(row) => {
                  setSelection(null);
                  onLiveUpdated?.(row);
                }}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
