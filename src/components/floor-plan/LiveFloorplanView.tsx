"use client";

/**
 * Floorplan: live serata o struttura (`structureOnly`).
 * Tavoli standard: dalla piantina sede. Extra serata: overlay temporaneo (coordinate su `event_extra_tables`),
 * non modifica la piantina standard.
 *
 * Modello v1: un solo stato live per tavolo per serata; niente split/merge/doppie prenotazioni sullo stesso tavolo.
 *
 * Live serata: in piantina si renderizzano solo i tavoli con almeno una prenotazione operativa mappabile
 * (`operationalMatter` + anchor floorplan); gli altri tavoli sede restano fuori fino al pass successivo.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable, EventExtraTable } from "@/db/schema";
import { LiveTableEditPanel, type LiveRow } from "./LiveTableEditPanel";
import { StructuralFloorplanObjectSvg } from "./StructuralFloorplanObjectSvg";
import { computeLiveFloorplanViewBoxWithDiagnostics } from "./floorplanContentBounds";
import {
  computeReservationOverlayRectsForTable,
  filterReservationsForPlacedVenueTables,
  groupReservationsByVenueTableId,
  tableReservationOverflowHeightBelow,
  type LiveMapReservation,
  type LiveReservationOverlayRect,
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
  /**
   * Prenotazioni serata: layer runtime solo rendering, non persistito in piantina.
   * Solo righe su `venue_table_id` collegati a un `TABLE` su questa piantina sono disegnate.
   */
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

type MapDragState = {
  id: string;
  startUserX: number;
  startUserY: number;
  originX: number;
  originY: number;
  w: number;
  h: number;
};

const EMPTY_VENUE_RESERVATION_MAP = new Map<string, LiveMapReservation[]>();
const NO_TABLE_RESERVATION_OVERFLOW = (): number => 0;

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
  const [dragPreview, setDragPreview] = useState<{ id: string; x: number; y: number } | null>(null);
  const dragCommitRef = useRef<{ id: string; x: number; y: number } | null>(null);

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

  const tableByObjectId = new Map<string, VenueTable>(
    tables.filter((t) => t.floorplanObjectId).map((t) => [t.floorplanObjectId!, t])
  );
  const liveByVenueTableId = new Map(
    liveRows.filter((r) => r.kind === "venue" && r.venueTableId).map((r) => [r.venueTableId!, r])
  );
  const liveByExtraId = new Map(
    liveRows.filter((r) => r.kind === "extra" && r.eventExtraTableId).map((r) => [r.eventExtraTableId!, r])
  );

  const tableObjects = objects.filter((o) => o.type === "TABLE" && tableByObjectId.has(o.id));
  const otherObjects = objects.filter((o) => o.type !== "TABLE" || !tableByObjectId.has(o.id));

  const placedVenueTableIds = useMemo(() => {
    const m = new Map(
      tables.filter((t) => t.floorplanObjectId).map((t) => [t.floorplanObjectId!, t] as const)
    );
    return new Set(
      objects.filter((o) => o.type === "TABLE" && m.has(o.id)).map((o) => m.get(o.id)!.id)
    );
  }, [objects, tables]);

  const mapReservationModel = useMemo(() => {
    if (structureOnly || !eventId) {
      return {
        byVenueTableId: EMPTY_VENUE_RESERVATION_MAP,
        tableLocalOverflowBelow: NO_TABLE_RESERVATION_OVERFLOW,
      };
    }
    const filtered = filterReservationsForPlacedVenueTables(venueReservations, placedVenueTableIds);
    const byVenueTableId = groupReservationsByVenueTableId(filtered);
    const tableLocalOverflowBelow = (o: FloorplanObject) => {
      const vt = tables.find((t) => t.floorplanObjectId === o.id);
      if (!vt) return 0;
      return tableReservationOverflowHeightBelow(byVenueTableId.get(vt.id)?.length ?? 0);
    };
    return { byVenueTableId, tableLocalOverflowBelow };
  }, [structureOnly, eventId, venueReservations, placedVenueTableIds, tables]);

  const reservationOverlaysByVenueTableId = useMemo(() => {
    const m = new Map<string, LiveReservationOverlayRect[]>();
    if (structureOnly || !eventId) return m;
    const tableObjectById = new Map(objects.filter((o) => o.type === "TABLE").map((o) => [o.id, o]));
    for (const t of tables) {
      if (!t.floorplanObjectId) continue;
      const o = tableObjectById.get(t.floorplanObjectId);
      if (!o) continue;
      const rows = mapReservationModel.byVenueTableId.get(t.id) ?? [];
      if (rows.length === 0) continue;
      m.set(t.id, computeReservationOverlayRectsForTable(o, rows));
    }
    return m;
  }, [structureOnly, eventId, objects, tables, mapReservationModel.byVenueTableId]);

  /** In live serata: solo tavoli con prenotazioni rilevanti su piantina; struttura / senza evento: tutti i tavoli mappati. */
  const tableObjectsForMap = useMemo(() => {
    if (structureOnly || !eventId) return tableObjects;
    return tableObjects.filter((o) => {
      const vt = tables.find((t) => t.floorplanObjectId === o.id);
      return vt != null && mapReservationModel.byVenueTableId.has(vt.id);
    });
  }, [structureOnly, eventId, tableObjects, tables, mapReservationModel.byVenueTableId]);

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

  const { viewBox, viewBoxDiagnostics } = useMemo(
    () => {
      const { viewBox: vb, diagnostics } = computeLiveFloorplanViewBoxWithDiagnostics({
        docWidth: floorplan.width,
        docHeight: floorplan.height,
        otherObjects,
        tableObjects: tableObjectsForMap,
        extrasOnMap,
        tableLocalOverflowBelow: mapReservationModel.tableLocalOverflowBelow,
      });
      return { viewBox: vb, viewBoxDiagnostics: diagnostics };
    },
    [
      floorplan.width,
      floorplan.height,
      otherObjects,
      tableObjectsForMap,
      extrasOnMap,
      mapReservationModel.tableLocalOverflowBelow,
    ]
  );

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
      nx = Math.max(0, Math.min(floorplan.width - mapDrag.w, nx));
      ny = Math.max(0, Math.min(floorplan.height - mapDrag.h, ny));
      const next = { id: mapDrag.id, x: nx, y: ny };
      dragCommitRef.current = next;
      setDragPreview(next);
    };
    const onUp = async () => {
      const preview = dragCommitRef.current;
      dragCommitRef.current = null;
      setMapDrag(null);
      setDragPreview(null);
      if (preview && interactiveLive && eventId) {
        try {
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
        } catch {
          /* ignore */
        }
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
  }, [mapDrag, floorplan.width, floorplan.height, clubSlug, interactiveLive, eventId, onExtraMapChanged]);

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
          {otherObjects.map((o) => (
            <StructuralFloorplanObjectSvg key={o.id} o={o} />
          ))}
          {tableObjectsForMap.map((o) => {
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
                {!structureOnly &&
                  eventId &&
                  (reservationOverlaysByVenueTableId.get(vt.id) ?? []).map((ov) => (
                    <g key={ov.reservationId} style={{ pointerEvents: "none" }}>
                      <rect
                        x={ov.x}
                        y={ov.y}
                        width={ov.width}
                        height={ov.height}
                        rx={2}
                        ry={2}
                        fill="rgba(30, 58, 138, 0.82)"
                        stroke="rgba(147, 197, 253, 0.95)"
                        strokeWidth={1}
                      />
                      <text
                        x={ov.x + 4}
                        y={ov.y + ov.height - 4}
                        fill="#e0e7ff"
                        fontSize={10}
                        style={{ userSelect: "none" }}
                      >
                        {ov.label.length > 48 ? `${ov.label.slice(0, 46)}…` : ov.label}
                      </text>
                    </g>
                  ))}
              </g>
            );
          })}
          {!structureOnly &&
            interactiveLive &&
            extrasOnMap.map((et) => {
              const live = liveByExtraId.get(et.id) ?? extraRowsForUi.find((r) => r.eventExtraTableId === et.id)!;
              const px =
                dragPreview?.id === et.id ? dragPreview.x : (et.mapCanvasX as number);
              const py =
                dragPreview?.id === et.id ? dragPreview.y : (et.mapCanvasY as number);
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
                    const start = { id: et.id, x: px, y: py };
                    dragCommitRef.current = start;
                    setMapDrag({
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
