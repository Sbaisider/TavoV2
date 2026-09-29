"use client";

/**
 * Floorplan: live serata o struttura (`structureOnly`).
 * Live serata: piantina strutturale invariata; i tavoli sede sulla mappa sono solo quelli con prenotazione operativa,
 * disegnati come blocchi runtime (coordinate `event_table_live.map_canvas_*`), draggabili, senza overlay testo prenotazione.
 * Tavoli live creati in serata: `venue_tables` con `table_kind = live_event`, stesse coordinate runtime sul canvas.
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable } from "@/db/schema";
import { LiveTableEditPanel, type LiveRow } from "./LiveTableEditPanel";
import {
  UnifiedVenueTableModal,
  reservationPayloadFromLiveRow,
  type UnifiedVenueReservationPayload,
} from "./UnifiedVenueTableModal";
import { SERATA_LIVE_SYNC, SERATA_RESERVATIONS_SYNC, type SerataSyncDetail } from "@/lib/serata-sync-events";
import { clubMutationFailure, clubMutationSuccessNotify } from "@/lib/club-mutation-handlers";
import type { ApiResultEnvelope } from "@/lib/structured-api-error";
import type { OptimisticTelemetryContext } from "@/lib/optimistic-write-telemetry";

const LFV_SOURCE = "LiveFloorplanView" as const;
const LFV_CTX_LIVE_MAP: OptimisticTelemetryContext = {
  entityType: "live_table",
  source: LFV_SOURCE,
  routePath: "PATCH /api/club/.../live-tables/[id] (map geometry)",
};
import { useBodyScrollLock } from "@/lib/body-scroll-lock";
import { StructuralFloorplanObjectSvg } from "./StructuralFloorplanObjectSvg";
import {
  boundsRectRotateAroundCenter,
  computeLiveFloorplanViewBoxWithDiagnostics,
} from "./floorplanContentBounds";
import { buildVenueTableByFloorplanObjectId } from "@/lib/venue-floorplan-link";
import { listSerataPlacementZones, pickInitialPositionInZones } from "@/lib/serata-floorplan-zones";
import {
  clampRuntimeTablePivotToCanvas,
  clampRuntimeTablePivotToSerataZones,
  hasRuntimeTableOverlap,
  normalizeRuntimeMapRotation,
  nudgeRuntimeTablePivotOutOfOverlap,
  resolveRuntimeDragWithoutOverlap,
  type AxisBounds,
  type RuntimeTableObstacle,
} from "@/lib/serata-runtime-table-geometry";
import { sumPaxPricesFromReservationJson } from "@/lib/pax-prices-total";
import { countPaxPaidFromJson } from "@/lib/pax-paid";
import {
  groupReservationsByVenueTableId,
  reservationEligibleForMapOverlay,
  type LiveMapReservation,
} from "./liveReservationOverlays";
import {
  clampRuntimeTableScale,
  runtimeTablePixelSize,
  runtimeTableScaleStorageKey,
  runtimeVenueLabelFontSizes,
  RUNTIME_TABLE_SCALE_MAX,
  RUNTIME_TABLE_SCALE_MIN,
  RUNTIME_TABLE_SHOW_GUEST_NAME_MIN_UI_SCALE,
} from "@/lib/serata-runtime-table-dimensions";
import { RuntimeVenueHoverTooltip, type RuntimeVenueHoverPayload } from "./RuntimeVenueHoverTooltip";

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
  /** Tavoli `live_event` per questa serata (`venue_tables`), stesso uso UI della precedente lista «extra». */
  liveEventVenueTables: VenueTable[];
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
  /** Snapshot prenotazioni complete (stesso contratto del modale lista) per aprire il modale unico da piantina. */
  venueReservationsFull?: UnifiedVenueReservationPayload[];
  /** Dopo PATCH/POST prenotazione da modale piantina: allinea stato locale alla lista. */
  onVenueReservationSaved?: (row: UnifiedVenueReservationPayload) => void;
  locationZoneNames: string[];
  zoneConfigHint: string | null;
  /** Serata aperta: mostra Stato nei modali/pannelli prenotazione live. */
  serataIsOpen: boolean;
  /** Serate: apre il modale composer ordine (stesso POST `from-serata`) senza uscire dalla pagina. */
  onOpenOrderComposer?: (reservationId: string) => void;
};

const STATUS_COLORS: Record<"FREE" | "RESERVED" | "ACTIVE", string> = {
  FREE: "rgba(34, 197, 94, 0.4)",
  RESERVED: "rgba(245, 158, 11, 0.5)",
  ACTIVE: "rgba(245, 185, 33, 0.5)",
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

const LIVE_STATUS_UI: Record<"FREE" | "RESERVED" | "ACTIVE", string> = {
  FREE: "Libero",
  RESERVED: "Prenotato",
  ACTIVE: "Arrivato",
};

function formatLiveStatusForUi(raw: string): string {
  if (raw === "FREE" || raw === "RESERVED" || raw === "ACTIVE") {
    return LIVE_STATUS_UI[raw];
  }
  if (raw === "SEATED") return "Arrivato";
  return raw;
}

const STRUCTURE_FILL = "rgba(148, 163, 184, 0.22)";

function liveEventHasFullMapLive(live: LiveRow | undefined): boolean {
  return (
    live != null &&
    live.mapCanvasX != null &&
    live.mapCanvasY != null &&
    live.mapCanvasW != null &&
    live.mapCanvasH != null
  );
}

type Selection = { venueTableId: string } | null;

type MapDragState =
  | {
      target: "liveEvent";
      id: string;
      pointerId: number;
      startUserX: number;
      startUserY: number;
      originX: number;
      originY: number;
      w: number;
      h: number;
      rot: number;
    }
  | {
      target: "venue";
      venueTableId: string;
      pointerId: number;
      startUserX: number;
      startUserY: number;
      originX: number;
      originY: number;
      w: number;
      h: number;
      rot: number;
    };

type DragPreviewState =
  | { target: "liveEvent"; id: string; x: number; y: number }
  | { target: "venue"; venueTableId: string; x: number; y: number };

type CommittedVenueRect = { vid: string; x: number; y: number; w: number; h: number; rot: number };

/** Movimento minimo (px schermo) prima di considerare drag reale vs click (stessa soglia per entrambi). */
const POINTER_DRAG_THRESHOLD_PX = 8;

const VENUE_ROTATION_ANIM_MS = 200;

type VenuePendingDrag = {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startUserX: number;
  startUserY: number;
  venueTableId: string;
  originX: number;
  originY: number;
  w: number;
  h: number;
  rot: number;
};

type ExtraPendingDrag = {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startUserX: number;
  startUserY: number;
  id: string;
  originX: number;
  originY: number;
  w: number;
  h: number;
  rot: number;
};

function buildVenueHoverPayload(
  vt: VenueTable,
  live: LiveRow,
  reservations: LiveMapReservation[] | undefined
): RuntimeVenueHoverPayload {
  const res = reservations?.[0];
  const guest = live.guestName?.trim() || res?.guestName?.trim() || "—";
  const pax =
    typeof res?.pax === "number" && Number.isFinite(res.pax) && res.pax > 0
      ? res.pax
      : live.peopleCount > 0
        ? live.peopleCount
        : 0;
  const pr = live.prName?.trim() || "—";
  const paxForTotal =
    typeof res?.pax === "number" && Number.isFinite(res.pax) && res.pax > 0
      ? Math.max(0, Math.floor(res.pax))
      : live.peopleCount > 0
        ? Math.max(0, Math.floor(live.peopleCount))
        : 0;
  const sum = sumPaxPricesFromReservationJson(live.paxPricesJson, paxForTotal);
  const totalDisplay =
    sum != null
      ? sum.toLocaleString("it-IT", { style: "currency", currency: "EUR" })
      : "—";
  const paidDisplay =
    paxForTotal > 0
      ? `${countPaxPaidFromJson(live.paxPaidJson ?? null, paxForTotal)}/${paxForTotal} pagato`
      : null;
  return {
    code: vt.code,
    guest,
    pax,
    pr,
    totalDisplay,
    paidDisplay,
  };
}

function truncateGuestForRuntimeLabel(guest: string, maxChars: number): string {
  const t = guest.trim();
  if (!t) return "";
  if (t.length <= maxChars) return t;
  return `${t.slice(0, Math.max(0, maxChars - 1))}…`;
}

/** Top-left persistito + dimensioni → centro geometrico (pivot rotazione / testo). */
function runtimeVenueRectCenter(x: number, y: number, w: number, h: number): { cx: number; cy: number } {
  return { cx: x + w / 2, cy: y + h / 2 };
}

/** Colore secondario nome cliente: alto contrasto su fill semitrasparenti della mappa live. */
const RUNTIME_VENUE_GUEST_NAME_FILL = "#e8eef5";

export function LiveFloorplanView({
  clubSlug,
  eventId,
  floorplan,
  objects,
  tables,
  liveRows,
  liveEventVenueTables,
  unplacedVenueTables = [],
  canEditLive,
  canManageReservations = false,
  structureOnly = false,
  onLiveUpdated,
  onExtraMapChanged,
  onLiveEditPanelOpenChange,
  venueReservations = [],
  venueReservationsFull = [],
  onVenueReservationSaved,
  locationZoneNames,
  zoneConfigHint,
  serataIsOpen,
  onOpenOrderComposer,
}: Props) {
  const interactiveLive = canEditLive && !structureOnly;
  const svgRef = useRef<SVGSVGElement | null>(null);

  const venueTableById = useMemo(() => {
    const m = new Map<string, VenueTable>();
    for (const t of tables) m.set(t.id, t);
    for (const t of unplacedVenueTables) m.set(t.id, t);
    for (const t of liveEventVenueTables) m.set(t.id, t);
    return m;
  }, [tables, unplacedVenueTables, liveEventVenueTables]);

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
  const venuePendingRef = useRef<VenuePendingDrag | null>(null);
  const extraPendingRef = useRef<ExtraPendingDrag | null>(null);
  const extraSuppressClickRef = useRef(false);

  const [runtimeTableScale, setRuntimeTableScaleState] = useState(1);
  const [venueHover, setVenueHover] = useState<{
    venueTableId: string;
    clientX: number;
    clientY: number;
    payload: RuntimeVenueHoverPayload;
  } | null>(null);

  /** Angolo di rotazione interpolato (gradi) solo durante l’animazione click/pannello. */
  const [venueRotLerpDeg, setVenueRotLerpDeg] = useState<Record<string, number>>({});
  /** Dopo l’animazione, rotazione target finché `committed` non riflette il PATCH (evita snap a rot vecchia). */
  const [venueRotOptimistic, setVenueRotOptimistic] = useState<Record<string, 0 | 90>>({});
  /** Dopo il drag, x/y finché `committed` non riflette il PATCH (evita flash alla posizione precedente). */
  const [venuePositionOptimistic, setVenuePositionOptimistic] = useState<
    Record<string, { x: number; y: number }>
  >({});
  /** Task 5.6: conflitto ottimistico su PATCH mappa (nessun toast globale). */
  const [liveMapStaleMessage, setLiveMapStaleMessage] = useState<string | null>(null);

  const dragContextRef = useRef<{
    placementZones: AxisBounds[];
    committedVenueRects: CommittedVenueRect[];
    liveEventObstacles: { id: string; x: number; y: number; w: number; h: number; rot: number }[];
    floorW: number;
    floorH: number;
  }>({
    placementZones: [],
    committedVenueRects: [],
    liveEventObstacles: [],
    floorW: 1,
    floorH: 1,
  });

  const liveCallbacksRef = useRef({
    clubSlug,
    eventId,
    interactiveLive,
    onLiveUpdated,
    onExtraMapChanged,
  });

  const rotatingVenueIdRef = useRef<string | null>(null);
  const venueRotAnimRafRef = useRef<number | null>(null);
  /** Per rilasciare pointer capture sul `<g>` tavolo dopo drag o click. */
  const lastVenuePointerTargetRef = useRef<SVGGElement | null>(null);
  const lastExtraPointerTargetRef = useRef<SVGGElement | null>(null);

  const globalRuntimeTablePx = useMemo(
    () => runtimeTablePixelSize(runtimeTableScale),
    [runtimeTableScale]
  );

  useEffect(() => {
    if (!eventId || typeof window === "undefined") return;
    const raw = localStorage.getItem(runtimeTableScaleStorageKey(eventId));
    if (raw != null) {
      const n = Number.parseFloat(raw);
      if (Number.isFinite(n)) setRuntimeTableScaleState(clampRuntimeTableScale(n));
    }
  }, [eventId]);

  useEffect(() => {
    if (!eventId || typeof window === "undefined") return;
    localStorage.setItem(runtimeTableScaleStorageKey(eventId), String(runtimeTableScale));
  }, [eventId, runtimeTableScale]);

  useEffect(() => {
    if (mapDrag) setVenueHover(null);
  }, [mapDrag]);

  useLayoutEffect(() => {
    liveCallbacksRef.current = {
      clubSlug,
      eventId,
      interactiveLive,
      onLiveUpdated,
      onExtraMapChanged,
    };
  });

  useEffect(() => {
    return () => {
      if (venueRotAnimRafRef.current != null) {
        cancelAnimationFrame(venueRotAnimRafRef.current);
        venueRotAnimRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!liveMapStaleMessage) return;
    const t = window.setTimeout(() => setLiveMapStaleMessage(null), 12_000);
    return () => window.clearTimeout(t);
  }, [liveMapStaleMessage]);

  useEffect(() => {
    if (selection) setVenueHover(null);
  }, [selection]);

  useEffect(() => {
    if (structureOnly) setSelection(null);
  }, [structureOnly]);

  useEffect(() => {
    setMapPortalReady(true);
  }, []);

  useBodyScrollLock(selection != null);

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
    () => new Map(liveRows.filter((r) => r.venueTableId).map((r) => [r.venueTableId!, r])),
    [liveRows]
  );

  const liveByVenueTableIdRef = useRef(liveByVenueTableId);
  useLayoutEffect(() => {
    liveByVenueTableIdRef.current = liveByVenueTableId;
  });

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

  const reservedVenueTableIdSet = useMemo(
    () => new Set(reservedVenueTableIdsSorted),
    [reservedVenueTableIdsSorted]
  );

  /**
   * Tavoli strutturali della piantina da disegnare come oggetti statici (posizione/dimensione layout):
   * - viewer struttura (`structureOnly` o nessun `eventId`): tutti.
   * - serata (`eventId` attivo): solo quelli SENZA runtime rect, cioè non ancora prenotati/live.
   *   Così la «Piantina serata» non è vuota all'apertura e l'operatore può cliccare un tavolo libero
   *   per aprire il modale prenotazione/live; una volta prenotato passa al runtime rect (no doppio render).
   */
  const staticTableObjectsToRender = useMemo(() => {
    if (structureOnly || !eventId) return floorplanTableObjects;
    return floorplanTableObjects.filter((o) => {
      const vt = tableByObjectId.get(o.id);
      return vt ? !reservedVenueTableIdSet.has(vt.id) : false;
    });
  }, [structureOnly, eventId, floorplanTableObjects, tableByObjectId, reservedVenueTableIdSet]);

  const objectById = useMemo(() => new Map(objects.map((o) => [o.id, o])), [objects]);

  const placementZones = useMemo(
    () => listSerataPlacementZones(structuralLayerObjects, floorplan.width, floorplan.height),
    [structuralLayerObjects, floorplan.width, floorplan.height]
  );

  const extrasOnMap = useMemo(
    () =>
      liveEventVenueTables.filter((vt) => liveEventHasFullMapLive(liveByVenueTableId.get(vt.id))),
    [liveEventVenueTables, liveByVenueTableId]
  );
  const extrasWithoutMap = useMemo(
    () =>
      liveEventVenueTables.filter((vt) => !liveEventHasFullMapLive(liveByVenueTableId.get(vt.id))),
    [liveEventVenueTables, liveByVenueTableId]
  );

  /** Geometria ostacoli/drag/viewBox per tavoli live_event (fonte: `event_table_live`). */
  const liveEventDragObstacles = useMemo(() => {
    const o: { id: string; x: number; y: number; w: number; h: number; rot: number }[] = [];
    for (const vt of extrasOnMap) {
      const live = liveByVenueTableId.get(vt.id);
      if (
        !live ||
        live.mapCanvasX == null ||
        live.mapCanvasY == null ||
        live.mapCanvasW == null ||
        live.mapCanvasH == null
      ) {
        continue;
      }
      o.push({
        id: vt.id,
        x: live.mapCanvasX,
        y: live.mapCanvasY,
        w: live.mapCanvasW,
        h: live.mapCanvasH,
        rot: normalizeRuntimeMapRotation(live.mapCanvasRotation),
      });
    }
    return o;
  }, [extrasOnMap, liveByVenueTableId]);

  const extrasMapBoundsInput = useMemo(
    () =>
      liveEventDragObstacles.map((r) => ({
        mapCanvasX: r.x,
        mapCanvasY: r.y,
        mapCanvasW: r.w,
        mapCanvasH: r.h,
        mapCanvasRotation: r.rot,
      })),
    [liveEventDragObstacles]
  );

  const committedRuntimeVenueRects = useMemo(() => {
    if (structureOnly || !eventId) return [];
    const { w: gw, h: gh } = globalRuntimeTablePx;
    return reservedVenueTableIdsSorted.map((vid, idx) => {
      const live = liveByVenueTableId.get(vid);
      const vt = venueTableById.get(vid);
      const fo = vt?.floorplanObjectId ? objectById.get(vt.floorplanObjectId) : undefined;
      const w = gw;
      const h = gh;
      const rot = normalizeRuntimeMapRotation(live?.mapCanvasRotation ?? fo?.rotation ?? 0);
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
    globalRuntimeTablePx,
  ]);

  const positionOverlayVenueRects = useMemo(() => {
    if (committedRuntimeVenueRects.length === 0) return committedRuntimeVenueRects;
    return committedRuntimeVenueRects.map((r) => {
      const pos = venuePositionOptimistic[r.vid];
      if (pos) return { ...r, x: pos.x, y: pos.y };
      return r;
    });
  }, [committedRuntimeVenueRects, venuePositionOptimistic]);

  /** Display: drag live > posizione post-drag ottimistica > committed. */
  const resolvedRuntimeVenueRects = useMemo(() => {
    if (positionOverlayVenueRects.length === 0) return positionOverlayVenueRects;
    if (!dragPreview || dragPreview.target !== "venue") return positionOverlayVenueRects;
    return positionOverlayVenueRects.map((r) =>
      r.vid === dragPreview.venueTableId ? { ...r, x: dragPreview.x, y: dragPreview.y } : r
    );
  }, [positionOverlayVenueRects, dragPreview]);

  const displayRuntimeVenueRects = useMemo(() => {
    return resolvedRuntimeVenueRects.map((r) => {
      const lerp = venueRotLerpDeg[r.vid];
      if (lerp !== undefined) return { ...r, rot: lerp };
      const opt = venueRotOptimistic[r.vid];
      if (opt !== undefined) return { ...r, rot: opt };
      return r;
    });
  }, [resolvedRuntimeVenueRects, venueRotLerpDeg, venueRotOptimistic]);

  useEffect(() => {
    setVenueRotOptimistic((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const next = { ...prev };
      let changed = false;
      for (const vid of Object.keys(prev)) {
        const r = committedRuntimeVenueRects.find((x) => x.vid === vid);
        if (r && normalizeRuntimeMapRotation(r.rot) === prev[vid]) {
          delete next[vid];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [committedRuntimeVenueRects]);

  useEffect(() => {
    setVenuePositionOptimistic((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const next = { ...prev };
      let changed = false;
      for (const vid of Object.keys(prev)) {
        const r = committedRuntimeVenueRects.find((x) => x.vid === vid);
        const pos = prev[vid]!;
        if (
          r &&
          Math.round(r.x) === Math.round(pos.x) &&
          Math.round(r.y) === Math.round(pos.y)
        ) {
          delete next[vid];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [committedRuntimeVenueRects]);

  useLayoutEffect(() => {
    dragContextRef.current = {
      placementZones,
      committedVenueRects: positionOverlayVenueRects,
      liveEventObstacles: liveEventDragObstacles,
      floorW: floorplan.width,
      floorH: floorplan.height,
    };
  });

  useEffect(() => {
    const s = venueMapSeedAttemptedRef.current;
    for (const k of [...s]) {
      if (!reservedVenueTableIdsSorted.includes(k)) s.delete(k);
    }
  }, [reservedVenueTableIdsSorted]);

  useEffect(() => {
    if (!interactiveLive || !eventId || structureOnly) return;
    const docW = floorplan.width;
    const docH = floorplan.height;
    for (let i = 0; i < reservedVenueTableIdsSorted.length; i++) {
      const vid = reservedVenueTableIdsSorted[i]!;
      const live = liveByVenueTableId.get(vid);
      if (!live?.id) continue;
      if (!live.updatedAt?.trim()) continue;
      if (live.mapCanvasX != null && live.mapCanvasY != null) continue;
      if (venueMapSeedAttemptedRef.current.has(vid)) continue;
      venueMapSeedAttemptedRef.current.add(vid);
      const vt = venueTableById.get(vid);
      const fo = vt?.floorplanObjectId ? objectById.get(vt.floorplanObjectId) : undefined;
      const w = globalRuntimeTablePx.w;
      const h = globalRuntimeTablePx.h;
      const rot = normalizeRuntimeMapRotation(live.mapCanvasRotation ?? fo?.rotation ?? 0);
      let { x, y } = pickInitialPositionInZones(placementZones, i, w, h);
      let c = clampRuntimeTablePivotToSerataZones(x, y, w, h, rot, placementZones);
      x = c.x;
      y = c.y;
      c = clampRuntimeTablePivotToCanvas(x, y, w, h, rot, docW, docH);
      x = c.x;
      y = c.y;
      const obstacles: RuntimeTableObstacle[] = [];
      for (const r of positionOverlayVenueRects) {
        if (r.vid === vid) continue;
        obstacles.push({ key: `venue:${r.vid}`, x: r.x, y: r.y, w: r.w, h: r.h, rot: r.rot });
      }
      for (const ex of liveEventDragObstacles) {
        obstacles.push({
          key: `liveEvent:${ex.id}`,
          x: ex.x,
          y: ex.y,
          w: ex.w,
          h: ex.h,
          rot: ex.rot,
        });
      }
      const selfKey = `venue:${vid}`;
      const unr = resolveRuntimeDragWithoutOverlap(x, y, x, y, w, h, rot, selfKey, obstacles);
      x = unr.x;
      y = unr.y;
      const nudged = nudgeRuntimeTablePivotOutOfOverlap(
        x,
        y,
        w,
        h,
        rot,
        selfKey,
        obstacles,
        docW,
        docH,
        placementZones
      );
      x = nudged.x;
      y = nudged.y;
      void (async () => {
        try {
          const res = await fetch(
            `/api/club/${encodeURIComponent(clubSlug)}/live-tables/${encodeURIComponent(vid)}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                eventId,
                expectedUpdatedAt: live.updatedAt,
                mapCanvasX: Math.round(x),
                mapCanvasY: Math.round(y),
                mapCanvasW: w,
                mapCanvasH: h,
                mapCanvasRotation: rot,
              }),
              credentials: "same-origin",
            }
          );
          const data = (await res.json()) as { ok?: boolean; data?: LiveRow; error?: unknown };
          if (data?.ok && data?.data) {
            clubMutationSuccessNotify(data as ApiResultEnvelope, LFV_CTX_LIVE_MAP);
            onLiveUpdated?.(data.data);
          } else {
            const fail = clubMutationFailure(
              data as ApiResultEnvelope,
              eventId ?? null,
              LFV_CTX_LIVE_MAP,
              "Aggiornamento mappa non riuscito."
            );
            if (fail.kind === "stale") setLiveMapStaleMessage(fail.message);
          }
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
    globalRuntimeTablePx.w,
    globalRuntimeTablePx.h,
    positionOverlayVenueRects,
    liveEventDragObstacles,
    floorplan.width,
    floorplan.height,
    setLiveMapStaleMessage,
  ]);

  const getLiveForVenueTable = useCallback(
    (venueTableId: string, tableUiLabel: string): LiveRow => {
      const row = liveByVenueTableId.get(venueTableId);
      if (row) return row;
      const vt = venueTableById.get(venueTableId);
      return {
        id: "",
        venueTableId,
        tableKind: vt?.tableKind ?? "structural",
        createdForEventId: vt?.createdForEventId ?? null,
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
    [liveByVenueTableId, venueTableById]
  );

  const patchVenueMapRotation = useCallback(async (vid: string, newRot: 0 | 90) => {
    const ctx = dragContextRef.current;
    const cb = liveCallbacksRef.current;
    if (!cb.interactiveLive || !cb.eventId) return;
    const rect = ctx.committedVenueRects.find((r) => r.vid === vid);
    if (!rect) return;
    const liveRow = liveByVenueTableIdRef.current.get(vid);
    if (liveRow?.mapCanvasX == null || liveRow?.mapCanvasY == null) return;
    if (!liveRow.updatedAt?.trim()) return;
    const { w, h } = rect;
    let { x, y } = rect;
    const docW = ctx.floorW;
    const docH = ctx.floorH;
    let c = clampRuntimeTablePivotToSerataZones(x, y, w, h, newRot, ctx.placementZones);
    x = c.x;
    y = c.y;
    c = clampRuntimeTablePivotToCanvas(x, y, w, h, newRot, docW, docH);
    x = c.x;
    y = c.y;
    const obstacles: RuntimeTableObstacle[] = [];
    for (const r of ctx.committedVenueRects) {
      if (r.vid === vid) continue;
      obstacles.push({ key: `venue:${r.vid}`, x: r.x, y: r.y, w: r.w, h: r.h, rot: r.rot });
    }
    for (const ex of ctx.liveEventObstacles) {
      obstacles.push({
        key: `liveEvent:${ex.id}`,
        x: ex.x,
        y: ex.y,
        w: ex.w,
        h: ex.h,
        rot: ex.rot,
      });
    }
    const selfKey = `venue:${vid}`;
    if (hasRuntimeTableOverlap(selfKey, x, y, w, h, newRot, obstacles)) {
      const nudged = nudgeRuntimeTablePivotOutOfOverlap(
        x,
        y,
        w,
        h,
        newRot,
        selfKey,
        obstacles,
        docW,
        docH,
        ctx.placementZones
      );
      x = nudged.x;
      y = nudged.y;
    }
    try {
      const res = await fetch(
        `/api/club/${encodeURIComponent(cb.clubSlug)}/live-tables/${encodeURIComponent(vid)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId: cb.eventId,
            expectedUpdatedAt: liveRow.updatedAt,
            mapCanvasX: Math.round(x),
            mapCanvasY: Math.round(y),
            mapCanvasW: w,
            mapCanvasH: h,
            mapCanvasRotation: newRot,
          }),
          credentials: "same-origin",
        }
      );
      const data = (await res.json()) as { ok?: boolean; data?: LiveRow; error?: unknown };
      if (data?.ok && data?.data) {
        clubMutationSuccessNotify(data as ApiResultEnvelope, LFV_CTX_LIVE_MAP);
        cb.onLiveUpdated?.(data.data);
      } else {
        const fail = clubMutationFailure(
          data as ApiResultEnvelope,
          cb.eventId ?? null,
          LFV_CTX_LIVE_MAP,
          "Rotazione mappa non riuscita."
        );
        if (fail.kind === "stale") setLiveMapStaleMessage(fail.message);
        setVenueRotOptimistic((prev) => {
          if (prev[vid] === undefined) return prev;
          const next = { ...prev };
          delete next[vid];
          return next;
        });
      }
    } catch {
      setVenueRotOptimistic((prev) => {
        if (prev[vid] === undefined) return prev;
        const next = { ...prev };
        delete next[vid];
        return next;
      });
    }
  }, [setLiveMapStaleMessage]);

  const runVenueRotationToggle = useCallback(
    (vid: string) => {
      if (mapDrag) return;
      if (rotatingVenueIdRef.current != null) return;
      const cb = liveCallbacksRef.current;
      if (!cb.interactiveLive || !cb.eventId) return;
      const liveRow = liveByVenueTableId.get(vid);
      if (liveRow?.mapCanvasX == null || liveRow?.mapCanvasY == null) return;
      const rect = positionOverlayVenueRects.find((r) => r.vid === vid);
      if (!rect) return;
      const fromN = normalizeRuntimeMapRotation(rect.rot);
      const toN: 0 | 90 = fromN === 0 ? 90 : 0;
      rotatingVenueIdRef.current = vid;
      const t0 = performance.now();
      const tick = (now: number) => {
        const u = Math.min(1, (now - t0) / VENUE_ROTATION_ANIM_MS);
        const smooth = u * u * (3 - 2 * u);
        const deg = fromN + (toN - fromN) * smooth;
        setVenueRotLerpDeg((prev) => ({ ...prev, [vid]: deg }));
        if (u < 1) {
          venueRotAnimRafRef.current = requestAnimationFrame(tick);
        } else {
          venueRotAnimRafRef.current = null;
          setVenueRotLerpDeg((prev) => {
            const n = { ...prev };
            delete n[vid];
            return n;
          });
          setVenueRotOptimistic((prev) => ({ ...prev, [vid]: toN }));
          void patchVenueMapRotation(vid, toN).finally(() => {
            rotatingVenueIdRef.current = null;
          });
        }
      };
      venueRotAnimRafRef.current = requestAnimationFrame(tick);
    },
    [mapDrag, positionOverlayVenueRects, liveByVenueTableId, patchVenueMapRotation]
  );

  const startVenuePointerSession = useCallback(
    (
      e: React.PointerEvent<SVGGElement>,
      r: { vid: string; x: number; y: number; w: number; h: number; rot: number }
    ) => {
      if (!interactiveLive || e.button !== 0) return;
      if (rotatingVenueIdRef.current != null) return;
      e.stopPropagation();
      setVenueHover(null);
      const svg = svgRef.current;
      const su = svg ? clientToSvgUser(svg, e.clientX, e.clientY) : { x: r.x, y: r.y };
      const pointerId = e.pointerId;
      const gEl = e.currentTarget;
      lastVenuePointerTargetRef.current = gEl;
      try {
        gEl.setPointerCapture(pointerId);
      } catch {
        /* alcuni browser / contesti */
      }
      venuePendingRef.current = {
        pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startUserX: su.x,
        startUserY: su.y,
        venueTableId: r.vid,
        originX: r.x,
        originY: r.y,
        w: r.w,
        h: r.h,
        rot: r.rot,
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const p = venuePendingRef.current;
        if (!p) return;
        const dist = Math.hypot(ev.clientX - p.startClientX, ev.clientY - p.startClientY);
        if (dist >= POINTER_DRAG_THRESHOLD_PX) {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          venuePendingRef.current = null;
          try {
            lastVenuePointerTargetRef.current?.releasePointerCapture?.(pointerId);
          } catch {
            /* ignore */
          }
          lastVenuePointerTargetRef.current = gEl;
          try {
            gEl.setPointerCapture(pointerId);
          } catch {
            /* ignore */
          }
          const start: DragPreviewState = {
            target: "venue",
            venueTableId: p.venueTableId,
            x: p.originX,
            y: p.originY,
          };
          dragCommitRef.current = start;
          setMapDrag({
            target: "venue",
            venueTableId: p.venueTableId,
            pointerId,
            startUserX: p.startUserX,
            startUserY: p.startUserY,
            originX: p.originX,
            originY: p.originY,
            w: p.w,
            h: p.h,
            rot: normalizeRuntimeMapRotation(p.rot),
          });
          setDragPreview(start);
        }
      };

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        const pendingSnap = venuePendingRef.current;
        venuePendingRef.current = null;
        try {
          lastVenuePointerTargetRef.current?.releasePointerCapture?.(pointerId);
        } catch {
          /* ignore */
        }
        lastVenuePointerTargetRef.current = null;
        if (
          pendingSnap &&
          Math.hypot(ev.clientX - pendingSnap.startClientX, ev.clientY - pendingSnap.startClientY) <
            POINTER_DRAG_THRESHOLD_PX
        ) {
          runVenueRotationToggle(pendingSnap.venueTableId);
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [interactiveLive, runVenueRotationToggle]
  );

  const startExtraPointerSession = useCallback(
    (
      e: React.PointerEvent<SVGGElement>,
      vt: VenueTable,
      live: LiveRow,
      px: number,
      py: number,
      w: number,
      h: number
    ) => {
      if (!interactiveLive || e.button !== 0) return;
      e.stopPropagation();
      const svg = svgRef.current;
      const su = svg ? clientToSvgUser(svg, e.clientX, e.clientY) : { x: px, y: py };
      const pointerId = e.pointerId;
      const erot = normalizeRuntimeMapRotation(live.mapCanvasRotation);
      const gEx = e.currentTarget;
      lastExtraPointerTargetRef.current = gEx;
      try {
        gEx.setPointerCapture(pointerId);
      } catch {
        /* ignore */
      }
      extraPendingRef.current = {
        pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startUserX: su.x,
        startUserY: su.y,
        id: vt.id,
        originX: px,
        originY: py,
        w,
        h,
        rot: erot,
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const p = extraPendingRef.current;
        if (!p) return;
        const dist = Math.hypot(ev.clientX - p.startClientX, ev.clientY - p.startClientY);
        if (dist >= POINTER_DRAG_THRESHOLD_PX) {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          extraPendingRef.current = null;
          try {
            lastExtraPointerTargetRef.current?.releasePointerCapture?.(pointerId);
          } catch {
            /* ignore */
          }
          lastExtraPointerTargetRef.current = gEx;
          try {
            gEx.setPointerCapture(pointerId);
          } catch {
            /* ignore */
          }
          const start: DragPreviewState = { target: "liveEvent", id: p.id, x: p.originX, y: p.originY };
          dragCommitRef.current = start;
          setMapDrag({
            target: "liveEvent",
            id: p.id,
            pointerId,
            startUserX: p.startUserX,
            startUserY: p.startUserY,
            originX: p.originX,
            originY: p.originY,
            w: p.w,
            h: p.h,
            rot: p.rot,
          });
          setDragPreview(start);
        }
      };

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        extraPendingRef.current = null;
        try {
          lastExtraPointerTargetRef.current?.releasePointerCapture?.(pointerId);
        } catch {
          /* ignore */
        }
        lastExtraPointerTargetRef.current = null;
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [interactiveLive]
  );

  const liveEventRowsForUi: LiveRow[] = liveEventVenueTables.map((vt) => {
    const row = liveByVenueTableId.get(vt.id);
    if (row) return row;
    return {
      id: "",
      venueTableId: vt.id,
      tableKind: "live_event" as const,
      createdForEventId: vt.createdForEventId ?? null,
      displayCode: vt.name?.trim() || vt.code,
      liveStatus: "FREE",
      peopleCount: 0,
      payersCount: 0,
      paymentSummary: null,
      prName: null,
      notes: null,
      guestName: null,
    };
  });

  const { viewBox, viewBoxDiagnostics } = useMemo(() => {
    if (structureOnly || !eventId) {
      const { viewBox: vb, diagnostics } = computeLiveFloorplanViewBoxWithDiagnostics({
        docWidth: floorplan.width,
        docHeight: floorplan.height,
        otherObjects: structuralLayerObjects,
        tableObjects: floorplanTableObjects,
        extrasOnMap: extrasMapBoundsInput,
        tableLocalOverflowBelow: () => 0,
      });
      return { viewBox: vb, viewBoxDiagnostics: diagnostics };
    }
    const { viewBox: vb, diagnostics } = computeLiveFloorplanViewBoxWithDiagnostics({
      docWidth: floorplan.width,
      docHeight: floorplan.height,
      otherObjects: structuralLayerObjects,
      tableObjects: [],
      extrasOnMap: extrasMapBoundsInput,
      tableLocalOverflowBelow: () => 0,
      runtimeVenueRects: displayRuntimeVenueRects.map((r) => ({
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
    extrasMapBoundsInput,
    displayRuntimeVenueRects,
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
    const snap = mapDrag;
    const svg = svgRef.current;
    const onMove = (e: PointerEvent) => {
      if (!svg) return;
      const ctx = dragContextRef.current;
      const cur = clientToSvgUser(svg, e.clientX, e.clientY);
      let nx = snap.originX + (cur.x - snap.startUserX);
      let ny = snap.originY + (cur.y - snap.startUserY);
      if (snap.target === "venue") {
        const w = snap.w;
        const h = snap.h;
        const rot = snap.rot;
        let c = clampRuntimeTablePivotToSerataZones(nx, ny, w, h, rot, ctx.placementZones);
        nx = c.x;
        ny = c.y;
        c = clampRuntimeTablePivotToCanvas(nx, ny, w, h, rot, ctx.floorW, ctx.floorH);
        nx = c.x;
        ny = c.y;
        const obstacles: RuntimeTableObstacle[] = [];
        for (const r of ctx.committedVenueRects) {
          if (r.vid === snap.venueTableId) continue;
          obstacles.push({
            key: `venue:${r.vid}`,
            x: r.x,
            y: r.y,
            w: r.w,
            h: r.h,
            rot: r.rot,
          });
        }
        for (const ex of ctx.liveEventObstacles) {
          obstacles.push({
            key: `liveEvent:${ex.id}`,
            x: ex.x,
            y: ex.y,
            w: ex.w,
            h: ex.h,
            rot: ex.rot,
          });
        }
        const resolved = resolveRuntimeDragWithoutOverlap(
          nx,
          ny,
          snap.originX,
          snap.originY,
          w,
          h,
          rot,
          `venue:${snap.venueTableId}`,
          obstacles
        );
        nx = resolved.x;
        ny = resolved.y;
      } else {
        const w = snap.w;
        const h = snap.h;
        const rot = snap.rot;
        let c = clampRuntimeTablePivotToCanvas(nx, ny, w, h, rot, ctx.floorW, ctx.floorH);
        nx = c.x;
        ny = c.y;
        const obstacles: RuntimeTableObstacle[] = [];
        for (const r of ctx.committedVenueRects) {
          obstacles.push({
            key: `venue:${r.vid}`,
            x: r.x,
            y: r.y,
            w: r.w,
            h: r.h,
            rot: r.rot,
          });
        }
        for (const ex of ctx.liveEventObstacles) {
          if (ex.id === snap.id) continue;
          obstacles.push({
            key: `liveEvent:${ex.id}`,
            x: ex.x,
            y: ex.y,
            w: ex.w,
            h: ex.h,
            rot: ex.rot,
          });
        }
        const resolved = resolveRuntimeDragWithoutOverlap(
          nx,
          ny,
          snap.originX,
          snap.originY,
          w,
          h,
          rot,
          `liveEvent:${snap.id}`,
          obstacles
        );
        nx = resolved.x;
        ny = resolved.y;
      }
      const next: DragPreviewState =
        snap.target === "liveEvent"
          ? { target: "liveEvent", id: snap.id, x: nx, y: ny }
          : { target: "venue", venueTableId: snap.venueTableId, x: nx, y: ny };
      dragCommitRef.current = next;
      setDragPreview(next);
    };
    const onUp = async () => {
      const preview = dragCommitRef.current;
      const cb = liveCallbacksRef.current;
      dragCommitRef.current = null;
      const willAttemptVenuePatch =
        preview &&
        preview.target === "venue" &&
        snap.target === "venue" &&
        cb.interactiveLive &&
        cb.eventId;
      if (willAttemptVenuePatch) {
        setVenuePositionOptimistic((prev) => ({
          ...prev,
          [preview.venueTableId]: { x: preview.x, y: preview.y },
        }));
      }
      setMapDrag(null);
      setDragPreview(null);
      try {
        if (snap.target === "venue") {
          lastVenuePointerTargetRef.current?.releasePointerCapture?.(snap.pointerId);
          lastVenuePointerTargetRef.current = null;
        } else {
          lastExtraPointerTargetRef.current?.releasePointerCapture?.(snap.pointerId);
          lastExtraPointerTargetRef.current = null;
        }
      } catch {
        /* ignore */
      }
      if (!preview || !cb.interactiveLive || !cb.eventId) return;
      try {
        if (preview.target === "liveEvent") {
          extraSuppressClickRef.current = true;
          try {
            const liveTok = liveByVenueTableIdRef.current.get(preview.id)?.updatedAt?.trim();
            if (liveTok) {
              const res = await fetch(
                `/api/club/${encodeURIComponent(cb.clubSlug)}/live-tables/${encodeURIComponent(preview.id)}`,
                {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    eventId: cb.eventId,
                    expectedUpdatedAt: liveTok,
                    mapCanvasX: Math.round(preview.x),
                    mapCanvasY: Math.round(preview.y),
                    mapCanvasW: snap.w,
                    mapCanvasH: snap.h,
                    mapCanvasRotation: snap.rot,
                  }),
                  credentials: "same-origin",
                }
              );
              const data = (await res.json()) as { ok?: boolean; data?: LiveRow; error?: unknown };
              if (data?.ok && data?.data) {
                clubMutationSuccessNotify(data as ApiResultEnvelope, LFV_CTX_LIVE_MAP);
                cb.onLiveUpdated?.(data.data);
              } else {
                const fail = clubMutationFailure(
                  data as ApiResultEnvelope,
                  cb.eventId ?? null,
                  LFV_CTX_LIVE_MAP,
                  "Trascinamento tavolo extra non riuscito."
                );
                if (fail.kind === "stale") setLiveMapStaleMessage(fail.message);
              }
              if (res.ok) cb.onExtraMapChanged?.();
            }
          } finally {
            requestAnimationFrame(() => {
              extraSuppressClickRef.current = false;
            });
          }
          return;
        }
        if (snap.target !== "venue") return;
        const venueId = preview.venueTableId;
        const venueTok = liveByVenueTableIdRef.current.get(venueId)?.updatedAt?.trim();
        if (!venueTok) {
          setVenuePositionOptimistic((prev) => {
            if (prev[venueId] === undefined) return prev;
            const next = { ...prev };
            delete next[venueId];
            return next;
          });
          return;
        }
        const res = await fetch(
          `/api/club/${encodeURIComponent(cb.clubSlug)}/live-tables/${encodeURIComponent(venueId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              eventId: cb.eventId,
              expectedUpdatedAt: venueTok,
              mapCanvasX: Math.round(preview.x),
              mapCanvasY: Math.round(preview.y),
              mapCanvasW: snap.w,
              mapCanvasH: snap.h,
              mapCanvasRotation: snap.rot,
            }),
            credentials: "same-origin",
          }
        );
        const data = (await res.json()) as { ok?: boolean; data?: LiveRow; error?: unknown };
        if (data?.ok && data?.data) {
          clubMutationSuccessNotify(data as ApiResultEnvelope, LFV_CTX_LIVE_MAP);
          cb.onLiveUpdated?.(data.data);
        } else {
          const fail = clubMutationFailure(
            data as ApiResultEnvelope,
            cb.eventId ?? null,
            LFV_CTX_LIVE_MAP,
            "Trascinamento tavolo non riuscito."
          );
          if (fail.kind === "stale") setLiveMapStaleMessage(fail.message);
          setVenuePositionOptimistic((prev) => {
            if (prev[venueId] === undefined) return prev;
            const next = { ...prev };
            delete next[venueId];
            return next;
          });
        }
      } catch {
        if (snap.target === "venue" && preview?.target === "venue") {
          const venueId = preview.venueTableId;
          setVenuePositionOptimistic((prev) => {
            if (prev[venueId] === undefined) return prev;
            const next = { ...prev };
            delete next[venueId];
            return next;
          });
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
      try {
        if (snap.target === "venue") {
          lastVenuePointerTargetRef.current?.releasePointerCapture?.(snap.pointerId);
        } else {
          lastExtraPointerTargetRef.current?.releasePointerCapture?.(snap.pointerId);
        }
      } catch {
        /* ignore */
      }
    };
  }, [mapDrag, setLiveMapStaleMessage]);

  const selectedLive: LiveRow | null =
    selection == null
      ? null
      : (() => {
          const vt = venueTableById.get(selection.venueTableId);
          if (!vt) return null;
          if (vt.tableKind === "live_event") {
            return (
              liveEventRowsForUi.find((r) => r.venueTableId === selection.venueTableId) ?? null
            );
          }
          return getLiveForVenueTable(vt.id, vt.code);
        })();

  const showVenueUnifiedModal =
    interactiveLive &&
    Boolean(eventId) &&
    selectedLive != null &&
    selectedLive.tableKind === "structural";
  const showExtraEditPanel =
    interactiveLive && Boolean(eventId) && selectedLive != null && selectedLive.tableKind === "live_event";
  const showLiveEditPanel = showVenueUnifiedModal || showExtraEditPanel;

  const tablesForVenueModal = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; code: string; name: string | null; sortOrder: number }[] = [];
    for (const t of [...tables, ...unplacedVenueTables]) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      out.push({
        id: t.id,
        code: t.code,
        name: t.name ?? null,
        sortOrder: t.sortOrder,
      });
    }
    return out;
  }, [tables, unplacedVenueTables]);

  const reservationForModalRaw =
    selectedLive?.tableKind === "structural" && selectedLive.reservationId
      ? venueReservationsFull.find((r) => r.id === selectedLive.reservationId) ??
        reservationPayloadFromLiveRow(selectedLive)
      : null;
  const reservationForModal =
    reservationForModalRaw && reservationForModalRaw.operationalMatter == null
      ? {
          ...reservationForModalRaw,
          operationalMatter: venueReservations.find((v) => v.id === reservationForModalRaw.id)?.operationalMatter,
        }
      : reservationForModalRaw;

  const reservationCreateFromLiveRow =
    selectedLive?.tableKind === "structural" &&
    !selectedLive.reservationId &&
    selectedLive.liveStatus === "FREE" &&
    canManageReservations
      ? selectedLive
      : null;

  const venueLiveWalkInRow =
    selectedLive?.tableKind === "structural" &&
    reservationForModal == null &&
    reservationCreateFromLiveRow == null
      ? selectedLive
      : null;

  const notifySerataReservationAndLiveSync = () => {
    if (!eventId) return;
    const detail: SerataSyncDetail = { eventId };
    window.dispatchEvent(new CustomEvent<SerataSyncDetail>(SERATA_LIVE_SYNC, { detail }));
    window.dispatchEvent(new CustomEvent<SerataSyncDetail>(SERATA_RESERVATIONS_SYNC, { detail }));
  };

  useEffect(() => {
    onLiveEditPanelOpenChange?.(showLiveEditPanel);
  }, [showLiveEditPanel, onLiveEditPanelOpenChange]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      {liveMapStaleMessage ? (
        <div
          role="alert"
          className="small"
          style={{
            padding: "var(--space-3) var(--space-4)",
            borderRadius: 8,
            background: "color-mix(in srgb, var(--warn, #b45309) 12%, var(--surface))",
            border: "1px solid color-mix(in srgb, var(--warn, #b45309) 35%, transparent)",
            color: "var(--text)",
          }}
        >
          {liveMapStaleMessage}
        </div>
      ) : null}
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
              {LIVE_STATUS_UI.FREE}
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
              {LIVE_STATUS_UI.RESERVED}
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
              {LIVE_STATUS_UI.ACTIVE}
            </span>
            {eventId ? (
              <label
                className="small"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  color: "var(--muted)",
                  marginLeft: "var(--space-2)",
                }}
              >
                <span style={{ whiteSpace: "nowrap" }}>Tavoli mappa</span>
                <input
                  type="range"
                  min={Math.round(RUNTIME_TABLE_SCALE_MIN * 100)}
                  max={Math.round(RUNTIME_TABLE_SCALE_MAX * 100)}
                  step={5}
                  value={Math.round(clampRuntimeTableScale(runtimeTableScale) * 100)}
                  onChange={(ev) =>
                    setRuntimeTableScaleState(clampRuntimeTableScale(Number(ev.target.value) / 100))
                  }
                  aria-label="Dimensione uniforme dei tavoli sulla piantina live"
                />
                <span
                  style={{ minWidth: 40, textAlign: "right", fontVariantNumeric: "tabular-nums" }}
                >
                  {Math.round(runtimeTableScale * 100)}%
                </span>
              </label>
            ) : null}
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
          {staticTableObjectsToRender.map((o) => {
              const vt = tableByObjectId.get(o.id)!;
              const live = getLiveForVenueTable(vt.id, vt.code);
              const isSelected =
                !structureOnly && selection?.venueTableId === vt.id;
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
                  onClick={() => interactiveLive && setSelection({ venueTableId: vt.id })}
                  data-testid={`live-table-${vt.code}`}
                  data-live-status={structureOnly ? undefined : live.liveStatus}
                  role={interactiveLive ? "button" : undefined}
                  aria-label={
                    structureOnly
                      ? structureTitle
                      : `Tavolo ${vt.code}, ${formatLiveStatusForUi(live.liveStatus)}`
                  }
                  {...(structureOnly ? { title: structureTitle } : {})}
                  tabIndex={interactiveLive ? 0 : undefined}
                  onKeyDown={(e) => {
                    if (interactiveLive && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      setSelection({ venueTableId: vt.id });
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
            displayRuntimeVenueRects.map((r) => {
              const vt = venueTableById.get(r.vid);
              if (!vt) return null;
              const live = getLiveForVenueTable(vt.id, vt.code);
              const isSelected = selection?.venueTableId === vt.id;
              const stroke = isSelected ? "var(--accent)" : "var(--line)";
              const resList = operationalByVenueTableId.get(r.vid);
              const guestRaw = live.guestName?.trim() || resList?.[0]?.guestName?.trim() || "";
              const uiScaleClamped = clampRuntimeTableScale(runtimeTableScale);
              const showGuestLine =
                uiScaleClamped >= RUNTIME_TABLE_SHOW_GUEST_NAME_MIN_UI_SCALE && Boolean(guestRaw);
              const { codePx, guestPx } = runtimeVenueLabelFontSizes(r.w, r.h);
              const maxGuestChars = Math.max(4, Math.floor(r.w / (guestPx * 0.55)));
              const guestShort = showGuestLine
                ? truncateGuestForRuntimeLabel(guestRaw, maxGuestChars)
                : "";
              const { cx, cy } = runtimeVenueRectCenter(r.x, r.y, r.w, r.h);
              const textClip = boundsRectRotateAroundCenter(r.x, r.y, r.w, r.h, r.rot);
              const clipW = textClip.maxX - textClip.minX;
              const clipH = textClip.maxY - textClip.minY;
              const lineGap = Math.max(3, Math.round(Math.min(codePx, guestPx) * 0.22));
              const blockH = showGuestLine && guestShort ? codePx + lineGap + guestPx : codePx;
              const yCode =
                showGuestLine && guestShort ? cy - blockH / 2 + codePx / 2 : cy;
              const yGuest = showGuestLine && guestShort ? cy - blockH / 2 + codePx + lineGap + guestPx / 2 : cy;
              return (
                <g
                  key={`venue-runtime-${r.vid}`}
                  style={{ cursor: interactiveLive ? "grab" : "default" }}
                  role="group"
                  data-testid={`live-table-${vt.code}`}
                  data-live-status={live.liveStatus}
                  aria-label={`Tavolo ${vt.code}, ${formatLiveStatusForUi(live.liveStatus)}. Tasto destro per aprire il pannello.`}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setVenueHover(null);
                    if (mapDrag) return;
                    if (interactiveLive && eventId) setSelection({ venueTableId: vt.id });
                  }}
                  onPointerEnter={(e) => {
                    if (mapDrag || e.pointerType !== "mouse") return;
                    setVenueHover({
                      venueTableId: r.vid,
                      clientX: e.clientX,
                      clientY: e.clientY,
                      payload: buildVenueHoverPayload(vt, live, resList),
                    });
                  }}
                  onPointerMove={(e) => {
                    if (venueHover?.venueTableId !== r.vid || e.pointerType !== "mouse") return;
                    setVenueHover((prev) =>
                      prev && prev.venueTableId === r.vid
                        ? { ...prev, clientX: e.clientX, clientY: e.clientY }
                        : prev
                    );
                  }}
                  onPointerLeave={() => {
                    setVenueHover((prev) => (prev?.venueTableId === r.vid ? null : prev));
                  }}
                  onPointerDown={(e) => startVenuePointerSession(e, r)}
                >
                  <defs>
                    <clipPath id={`rt-tclip-${r.vid}`} clipPathUnits="userSpaceOnUse">
                      <rect x={textClip.minX} y={textClip.minY} width={clipW} height={clipH} />
                    </clipPath>
                  </defs>
                  <g transform={`translate(${cx}, ${cy}) rotate(${r.rot})`}>
                    <rect
                      x={-r.w / 2}
                      y={-r.h / 2}
                      width={r.w}
                      height={r.h}
                      fill={STATUS_COLORS[live.liveStatus]}
                      stroke={stroke}
                      strokeWidth={isSelected ? 2 : 1}
                    />
                  </g>
                  <g
                    clipPath={`url(#rt-tclip-${r.vid})`}
                    style={{ pointerEvents: "none" }}
                  >
                    {!showGuestLine || !guestShort ? (
                      <text
                        x={cx}
                        y={yCode}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="var(--text)"
                        fontSize={codePx}
                        fontWeight={600}
                      >
                        {vt.code}
                      </text>
                    ) : (
                      <>
                        <text
                          x={cx}
                          y={yCode}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="var(--text)"
                          fontSize={codePx}
                          fontWeight={600}
                        >
                          {vt.code}
                        </text>
                        <text
                          x={cx}
                          y={yGuest}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={RUNTIME_VENUE_GUEST_NAME_FILL}
                          fontSize={guestPx}
                          fontWeight={500}
                        >
                          {guestShort}
                        </text>
                      </>
                    )}
                  </g>
                </g>
              );
            })}
          {!structureOnly &&
            interactiveLive &&
            extrasOnMap.map((vt) => {
              const live =
                liveByVenueTableId.get(vt.id) ??
                liveEventRowsForUi.find((r) => r.venueTableId === vt.id)!;
              const lx = live.mapCanvasX ?? 0;
              const ly = live.mapCanvasY ?? 0;
              const lw = live.mapCanvasW ?? 0;
              const lh = live.mapCanvasH ?? 0;
              const px =
                dragPreview?.target === "liveEvent" && dragPreview.id === vt.id ? dragPreview.x : lx;
              const py =
                dragPreview?.target === "liveEvent" && dragPreview.id === vt.id ? dragPreview.y : ly;
              const w = lw;
              const h = lh;
              const rot = normalizeRuntimeMapRotation(live.mapCanvasRotation);
              const isSel = selection?.venueTableId === vt.id;
              const stroke = isSel ? "var(--accent)" : "var(--line)";
              const label = (vt.name ?? "").trim() || vt.code;
              return (
                <g
                  key={`live-event-${vt.id}`}
                  transform={`translate(${px}, ${py}) rotate(${rot})`}
                  style={{ cursor: interactiveLive ? "grab" : "default" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (extraSuppressClickRef.current) {
                      extraSuppressClickRef.current = false;
                      return;
                    }
                    if (interactiveLive) setSelection({ venueTableId: vt.id });
                  }}
                  onPointerDown={(e) => startExtraPointerSession(e, vt, live, px, py, w, h)}
                  role="button"
                  aria-label={`Tavolo extra ${label}, ${formatLiveStatusForUi(live.liveStatus)}`}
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
                    {label.length > 18 ? `${label.slice(0, 16)}…` : label}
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
              const isSel = selection?.venueTableId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  className="btn small"
                  onClick={() => {
                    if (interactiveLive && eventId) setSelection({ venueTableId: t.id });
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
                  <span style={{ marginLeft: 8, color: chip.sub, fontSize: 12 }}>
                    {formatLiveStatusForUi(status)}
                  </span>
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
              const row = liveEventRowsForUi.find((r) => r.venueTableId === et.id);
              if (!row?.venueTableId) return null;
              const eid = row.venueTableId;
              const isSel = selection?.venueTableId === eid;
              return (
                <button
                  key={eid}
                  type="button"
                  className="btn small"
                  onClick={() => setSelection({ venueTableId: eid })}
                  style={{
                    borderColor: isSel ? "var(--accent)" : undefined,
                    background: isSel ? "var(--surface)" : undefined,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{row.displayCode}</span>
                  <span style={{ marginLeft: 8, color: "var(--muted)" }}>
                    {formatLiveStatusForUi(row.liveStatus)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mapPortalReady && venueHover ? (
        <RuntimeVenueHoverTooltip
          payload={venueHover.payload}
          clientX={venueHover.clientX}
          clientY={venueHover.clientY}
        />
      ) : null}

      {mapPortalReady && showVenueUnifiedModal && eventId && selectedLive?.tableKind === "structural" ? (
        <UnifiedVenueTableModal
          mode="reservation"
          open
          reservation={reservationForModal}
          reservationCreateFromLiveRow={reservationCreateFromLiveRow}
          venueLiveWalkInRow={venueLiveWalkInRow}
          canEditLiveWalkIn={canEditLive}
          clubSlug={clubSlug}
          eventId={eventId}
          tables={tablesForVenueModal}
          serataIsOpen={serataIsOpen}
          onRequestCreateOrder={onOpenOrderComposer}
          onClose={() => setSelection(null)}
          onSavedReservation={(row) => {
            onVenueReservationSaved?.(row);
          }}
          locationZoneNames={locationZoneNames}
          zoneConfigHint={zoneConfigHint}
          onDeletedReservation={() => {
            setSelection(null);
          }}
          onCreatedFromLiveRow={(row) => {
            setSelection(null);
            onLiveUpdated?.(row);
          }}
          onVenueLiveWalkInSaved={(row) => {
            setSelection(null);
            onLiveUpdated?.(row);
          }}
          notifyLiveSync={notifySerataReservationAndLiveSync}
        />
      ) : null}
      {mapPortalReady &&
        showExtraEditPanel &&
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
                canManageReservations={canManageReservations}
                onExtraMapChanged={onExtraMapChanged}
                onClose={() => setSelection(null)}
                onSaved={(row) => {
                  setSelection(null);
                  onLiveUpdated?.(row);
                }}
                serataIsOpen={serataIsOpen}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
