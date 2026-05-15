"use client";

/**
 * Club floorplan configurator: shows locked structural base + editable operational objects
 * (TABLE, LABEL, OBSTACLE_RECT). venue_tables is source of truth for table data; editor
 * syncs position/size via floorplan_objects and code/capacity via venue_tables.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FloorplanObject } from "@/db/schema";
import type { VenueTable } from "@/db/schema";
import { parseObjectMeta, parseLabelFontSize, polygonPointsToPathD } from "./floorplanSvgUtils";

const HANDLE_R = 8;
const MIN_SIZE = 20;
const SAFE_MARGIN = 24;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2;

/** Read-only viewer: scale 1 = entire document visible (fit); no zoom-out below fit. */
const READ_SCALE_MIN = 1;
const READ_SCALE_MAX = 2.5;
const READ_ZOOM_STEP = 1.09;
/** Definite height so SVG `height: 100%` + `meet` actually fit in the box (not intrinsic viewBox height). */
const READ_VIEWER_HEIGHT_CSS = "max(300px, min(68vh, calc(100dvh - 240px)))";
/** Inner inset so the map does not touch the frame; improves perceived fit. */
const READ_VIEWER_INSET_PX = 14;

type ObjWithMeta = FloorplanObject & { venueTable?: VenueTable };

type Props = {
  clubSlug: string;
  floorplanId: string;
  tenantId: string;
  width: number;
  height: number;
  initialObjects: FloorplanObject[];
  initialTables: VenueTable[];
  canEdit: boolean;
};

function clamp(x: number, min: number, max: number) {
  return Math.max(min, Math.min(max, x));
}

export function ClubFloorplanEditor({
  clubSlug,
  floorplanId,
  tenantId,
  width,
  height,
  initialObjects,
  initialTables,
  canEdit,
}: Props) {
  const tableByObjectId = new Map<string, VenueTable>(
    initialTables
      .filter((t) => t.floorplanObjectId)
      .map((t) => [t.floorplanObjectId!, t])
  );

  const [lockedObjects] = useState<ObjWithMeta[]>(() =>
    initialObjects.filter((o) => o.isLocked).map((o) => ({ ...o, venueTable: tableByObjectId.get(o.id) }))
  );
  const [unlockedObjects, setUnlockedObjects] = useState<ObjWithMeta[]>(() =>
    initialObjects.filter((o) => !o.isLocked).map((o) => ({ ...o, venueTable: tableByObjectId.get(o.id) }))
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  /** Read-only: scale 1 = full document fit; cx/cy = view center in document space (for zoom > 1 + pan). */
  const [readView, setReadView] = useState(() => ({
    scale: 1,
    cx: width / 2,
    cy: height / 2,
  }));
  const [readDragging, setReadDragging] = useState(false);
  const readPanRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startCx: number;
    startCy: number;
    vbW: number;
    vbH: number;
    rectW: number;
    rectH: number;
  } | null>(null);
  /**
   * Strumento lente con Z tenuto premuto (Photoshop/Figma-style), allineato all'editor.
   * - Z down: cursor → lente, drag orizzontale = scrubby zoom.
   * - Lo zoom è ancorato al world point sotto il cursore iniziale (non al centro).
   * - Z up: chiude lo strumento e qualsiasi drag in corso.
   */
  const [readZoomToolActive, setReadZoomToolActive] = useState(false);
  const readZoomDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startScale: number;
    /** world point sotto il cursore al pointerdown (resta ancorato) */
    anchorWX: number;
    anchorWY: number;
    /** local point nel rettangolo dell'SVG (px) */
    anchorLX: number;
    anchorLY: number;
    rectW: number;
    rectH: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [newTableCodes, setNewTableCodes] = useState<Record<string, string>>({});
  const viewportRef = useRef<HTMLDivElement>(null);
  const readSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!canEdit) {
      setReadView({ scale: 1, cx: width / 2, cy: height / 2 });
      readPanRef.current = null;
      setReadDragging(false);
      readZoomDragRef.current = null;
      setReadZoomToolActive(false);
    }
  }, [canEdit, width, height, floorplanId]);

  // Tastiera: Z tenuto premuto → strumento lente (read-only). Stesso pattern dell'editor.
  // Ignora se il focus è su un input/textarea (in viewer read-only non ce ne sono, ma è cintura).
  useEffect(() => {
    if (canEdit) return;
    function isEditableTarget(t: EventTarget | null): boolean {
      if (!(t instanceof HTMLElement)) return false;
      const tag = t.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select" || t.isContentEditable;
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== "z" && e.key !== "Z") return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      setReadZoomToolActive(true);
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.key !== "z" && e.key !== "Z") return;
      setReadZoomToolActive(false);
      readZoomDragRef.current = null;
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [canEdit]);

  const allObjects = [...lockedObjects, ...unlockedObjects];

  const getWorld = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const el = viewportRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left - pan.x) / zoom,
        y: (e.clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const updateUnlocked = useCallback(
    (id: string, patch: Partial<Pick<FloorplanObject, "x" | "y" | "width" | "height" | "rotation" | "label">>) => {
      setUnlockedObjects((prev) =>
        prev.map((o) => {
          if (o.id !== id) return o;
          const w = patch.width ?? o.width;
          const h = patch.height ?? o.height;
          return {
            ...o,
            ...patch,
            width: Math.max(MIN_SIZE, w),
            height: Math.max(MIN_SIZE, h),
            x: patch.x ?? clamp(o.x, SAFE_MARGIN, width - SAFE_MARGIN - (patch.width ?? o.width)),
            y: patch.y ?? clamp(o.y, SAFE_MARGIN, height - SAFE_MARGIN - (patch.height ?? o.height)),
          };
        })
      );
    },
    [width, height]
  );

  const addObject = useCallback(
    (type: "TABLE" | "LABEL" | "OBSTACLE_RECT") => {
      const id = crypto.randomUUID();
      const x = SAFE_MARGIN;
      const y = SAFE_MARGIN;
      const w = type === "LABEL" ? 80 : 60;
      const h = type === "LABEL" ? 24 : 60;
      const newObj: ObjWithMeta = {
        id,
        tenantId: "",
        floorplanId,
        type,
        isLocked: false,
        x,
        y,
        width: w,
        height: h,
        rotation: 0,
        label: type === "LABEL" ? "Etichetta" : null,
        metaJson: null,
        createdAt: "",
        updatedAt: "",
      };
      setUnlockedObjects((prev) => [...prev, newObj]);
      setSelectedId(id);
      if (type === "TABLE") setNewTableCodes((c) => ({ ...c, [id]: "" }));
    },
    [floorplanId]
  );

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    setUnlockedObjects((prev) => prev.filter((o) => o.id !== selectedId));
    setSelectedId(null);
  }, [selectedId]);

  const save = useCallback(async () => {
    setSaveError(null);
    setSaving(true);
    try {
      const payload = unlockedObjects.map((o) => ({
        id: o.id,
        type: o.type,
        x: o.x,
        y: o.y,
        width: o.width,
        height: o.height,
        rotation: o.rotation,
        label: o.label,
        metaJson: o.metaJson,
      }));
      const res = await fetch(`/api/floorplans/${floorplanId}/objects`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!data?.ok) {
        setSaveError(data?.error?.message ?? data?.error ?? "Errore salvataggio");
        return;
      }
      for (const o of unlockedObjects) {
        if (o.type !== "TABLE") continue;
        const existing = tableByObjectId.get(o.id);
        const code = newTableCodes[o.id] ?? existing?.code ?? `T${o.id.slice(0, 6)}`;
        if (existing) {
          await fetch(`/api/tables/${existing.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              code: code.trim() || existing.code,
              floorplanObjectId: o.id,
            }),
            credentials: "same-origin",
          });
        } else {
          await fetch("/api/tables", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              tenantId,
              floorplanId,
              floorplanObjectId: o.id,
              code: code.trim() || "T1",
            }),
            credentials: "same-origin",
          });
        }
      }
    } finally {
      setSaving(false);
    }
  }, [floorplanId, tenantId, unlockedObjects, newTableCodes, tableByObjectId]);

  const interactionRef = useRef<{
    mode: "drag" | "resize";
    id: string;
    start: { x: number; y: number };
    startObj: { x: number; y: number; width: number; height: number };
    handle?: "nw" | "ne" | "sw" | "se";
  } | null>(null);

  const hitTest = useCallback(
    (world: { x: number; y: number }) => {
      for (let i = allObjects.length - 1; i >= 0; i--) {
        const o = allObjects[i];
        const { x, y, width: w, height: h } = o;
        if (world.x >= x && world.x <= x + w && world.y >= y && world.y <= y + h) {
          if (o.isLocked) return { kind: "locked" as const, id: o.id };
          if (selectedId === o.id) {
            const handles: ("nw" | "ne" | "sw" | "se")[] = ["nw", "ne", "sw", "se"];
            const coords: [number, number][] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
            for (let hi = 0; hi < 4; hi++) {
              const [cx, cy] = coords[hi];
              if (Math.hypot(world.x - cx, world.y - cy) <= HANDLE_R) return { kind: "resize" as const, id: o.id, handle: handles[hi] };
            }
          }
          return { kind: "drag" as const, id: o.id };
        }
      }
      return { kind: "canvas" as const };
    },
    [allObjects, selectedId]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!canEdit) return;
      if (e.button !== 0) return;
      const world = getWorld(e);
      const hit = hitTest(world);
      if (hit.kind === "locked") return;
      if (hit.kind === "canvas") {
        setSelectedId(null);
        return;
      }
      if (hit.kind === "resize" && "handle" in hit) {
        const o = allObjects.find((x) => x.id === hit.id);
        if (o) {
          interactionRef.current = { mode: "resize", id: o.id, start: world, startObj: { x: o.x, y: o.y, width: o.width, height: o.height }, handle: hit.handle };
          setSelectedId(o.id);
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      if (hit.kind === "drag") {
        const o = allObjects.find((x) => x.id === hit.id);
        if (o && !o.isLocked) {
          setSelectedId(o.id);
          interactionRef.current = { mode: "drag", id: o.id, start: world, startObj: { x: o.x, y: o.y, width: o.width, height: o.height } };
        }
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    [getWorld, hitTest, allObjects]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!canEdit) return;
      const world = getWorld(e);
      const cur = interactionRef.current;
      if (!cur) return;
      const dx = world.x - cur.start.x;
      const dy = world.y - cur.start.y;
      if (cur.mode === "drag") {
        updateUnlocked(cur.id, {
          x: cur.startObj.x + dx,
          y: cur.startObj.y + dy,
        });
      } else if (cur.mode === "resize" && cur.handle) {
        const { startObj } = cur;
        let x = startObj.x;
        let y = startObj.y;
        let w = startObj.width;
        let h = startObj.height;
        switch (cur.handle) {
          case "se":
            w = Math.max(MIN_SIZE, startObj.width + dx);
            h = Math.max(MIN_SIZE, startObj.height + dy);
            break;
          case "sw":
            x = startObj.x + dx;
            w = Math.max(MIN_SIZE, startObj.width - dx);
            h = Math.max(MIN_SIZE, startObj.height + dy);
            break;
          case "ne":
            y = startObj.y + dy;
            w = Math.max(MIN_SIZE, startObj.width + dx);
            h = Math.max(MIN_SIZE, startObj.height - dy);
            break;
          case "nw":
            x = startObj.x + dx;
            y = startObj.y + dy;
            w = Math.max(MIN_SIZE, startObj.width - dx);
            h = Math.max(MIN_SIZE, startObj.height - dy);
            break;
        }
        updateUnlocked(cur.id, { x, y, width: w, height: h });
      }
    },
    [getWorld, updateUnlocked]
  );

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    interactionRef.current = null;
  }, []);

  /** Calcola la viewBox corrente (vbX, vbY, vbW, vbH) dal readView, clampata ai bordi. */
  const computeViewBox = useCallback(
    (scale: number, cx: number, cy: number) => {
      const z = clamp(scale, READ_SCALE_MIN, READ_SCALE_MAX);
      const vbW = width / z;
      const vbH = height / z;
      let vbX = cx - vbW / 2;
      let vbY = cy - vbH / 2;
      vbX = clamp(vbX, 0, Math.max(0, width - vbW));
      vbY = clamp(vbY, 0, Math.max(0, height - vbH));
      return { vbX, vbY, vbW, vbH };
    },
    [width, height]
  );

  const handleReadPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      const el = readSvgRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const rectW = Math.max(1, rect.width);
      const rectH = Math.max(1, rect.height);

      // Strumento lente (Z tenuto premuto): scrubby zoom ancorato al punto cliccato.
      if (readZoomToolActive) {
        const scale = clamp(readView.scale, READ_SCALE_MIN, READ_SCALE_MAX);
        const { vbX, vbY, vbW, vbH } = computeViewBox(scale, readView.cx, readView.cy);
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;
        const anchorWX = vbX + (localX / rectW) * vbW;
        const anchorWY = vbY + (localY / rectH) * vbH;
        readZoomDragRef.current = {
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startScale: scale,
          anchorWX,
          anchorWY,
          anchorLX: localX,
          anchorLY: localY,
          rectW,
          rectH,
        };
        try { el.setPointerCapture(e.pointerId); } catch { /* */ }
        e.preventDefault();
        return;
      }

      // Pan classico (solo se zoomato in)
      const z = clamp(readView.scale, READ_SCALE_MIN, READ_SCALE_MAX);
      if (z <= READ_SCALE_MIN + 1e-9) return;
      const vbW = width / z;
      const vbH = height / z;
      readPanRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startCx: readView.cx,
        startCy: readView.cy,
        vbW,
        vbH,
        rectW,
        rectH,
      };
      setReadDragging(true);
      el.setPointerCapture(e.pointerId);
    },
    [readZoomToolActive, readView.cx, readView.cy, readView.scale, width, height, computeViewBox]
  );

  const handleReadPointerMove = useCallback(
    (e: React.PointerEvent) => {
      // Scrubby zoom (Z): orizzontale = delta zoom, ancorato al world point iniziale.
      const zd = readZoomDragRef.current;
      if (zd && zd.pointerId === e.pointerId) {
        const deltaX = e.clientX - zd.startClientX;
        const nextScale = clamp(zd.startScale + deltaX * 0.005, READ_SCALE_MIN, READ_SCALE_MAX);
        // newCx tale che anchorWX cade ancora a localX:
        //   anchorWX = vbX + (anchorLX/rectW)*vbW
        //   vbX = newCx - vbW/2  →  newCx = anchorWX - (anchorLX/rectW - 0.5)*vbW
        const newVbW = width / nextScale;
        const newVbH = height / nextScale;
        let newCx = zd.anchorWX - ((zd.anchorLX / zd.rectW) - 0.5) * newVbW;
        let newCy = zd.anchorWY - ((zd.anchorLY / zd.rectH) - 0.5) * newVbH;
        // clamp così che la viewBox stia nei bordi del documento
        newCx = clamp(newCx, newVbW / 2, width - newVbW / 2);
        newCy = clamp(newCy, newVbH / 2, height - newVbH / 2);
        if (nextScale <= READ_SCALE_MIN + 1e-9) {
          setReadView({ scale: 1, cx: width / 2, cy: height / 2 });
        } else {
          setReadView({ scale: nextScale, cx: newCx, cy: newCy });
        }
        return;
      }

      // Pan
      const d = readPanRef.current;
      if (!d || d.pointerId !== e.pointerId) return;
      const rdx = (e.clientX - d.startClientX) * (d.vbW / d.rectW);
      const rdy = (e.clientY - d.startClientY) * (d.vbH / d.rectH);
      const nx = d.startCx - rdx;
      const ny = d.startCy - rdy;
      setReadView((rv) => {
        const zz = clamp(rv.scale, READ_SCALE_MIN, READ_SCALE_MAX);
        const vbW = width / zz;
        const vbH = height / zz;
        let vbX = nx - vbW / 2;
        let vbY = ny - vbH / 2;
        vbX = clamp(vbX, 0, Math.max(0, width - vbW));
        vbY = clamp(vbY, 0, Math.max(0, height - vbH));
        return { ...rv, cx: vbX + vbW / 2, cy: vbY + vbH / 2 };
      });
    },
    [width, height]
  );

  const handleReadPointerUp = useCallback((e: React.PointerEvent) => {
    // Chiudi prima eventuale scrubby zoom
    const zd = readZoomDragRef.current;
    if (zd && zd.pointerId === e.pointerId) {
      readZoomDragRef.current = null;
      try { readSvgRef.current?.releasePointerCapture(e.pointerId); } catch { /* */ }
      return;
    }
    const d = readPanRef.current;
    if (d?.pointerId !== e.pointerId) return;
    readPanRef.current = null;
    setReadDragging(false);
    try {
      readSvgRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* not captured */
      }
    }
  }, []);

  const onViewportPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!canEdit) {
        handleReadPointerDown(e);
        return;
      }
      handlePointerDown(e);
    },
    [canEdit, handleReadPointerDown, handlePointerDown]
  );

  const onViewportPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!canEdit) {
        handleReadPointerMove(e);
        return;
      }
      handlePointerMove(e);
    },
    [canEdit, handleReadPointerMove, handlePointerMove]
  );

  const onViewportPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!canEdit) {
        handleReadPointerUp(e);
        return;
      }
      handlePointerUp(e);
    },
    [canEdit, handleReadPointerUp, handlePointerUp]
  );

  const onViewportPointerCancel = useCallback(
    (e: React.PointerEvent) => {
      if (!canEdit) {
        handleReadPointerUp(e);
        return;
      }
      handlePointerUp(e);
    },
    [canEdit, handleReadPointerUp, handlePointerUp]
  );

  const selectedObj = selectedId ? allObjects.find((o) => o.id === selectedId) : null;

  /** Read-only: viewBox from scale (1 = full fit) + optional pan when zoomed in. */
  const readOnlyViewBox = useMemo(() => {
    if (canEdit || width <= 0 || height <= 0) return null;
    const z = clamp(readView.scale, READ_SCALE_MIN, READ_SCALE_MAX);
    if (z <= READ_SCALE_MIN + 1e-9) {
      return `0 0 ${width} ${height}`;
    }
    const vbW = width / z;
    const vbH = height / z;
    let vbX = readView.cx - vbW / 2;
    let vbY = readView.cy - vbH / 2;
    vbX = clamp(vbX, 0, Math.max(0, width - vbW));
    vbY = clamp(vbY, 0, Math.max(0, height - vbH));
    return `${vbX} ${vbY} ${vbW} ${vbH}`;
  }, [canEdit, width, height, readView]);

  const readZoomIn = useCallback(() => {
    setReadView((rv) => {
      const z = clamp(rv.scale * READ_ZOOM_STEP, READ_SCALE_MIN, READ_SCALE_MAX);
      return { ...rv, scale: z };
    });
  }, []);

  const readZoomOut = useCallback(() => {
    setReadView((rv) => {
      const z = clamp(rv.scale / READ_ZOOM_STEP, READ_SCALE_MIN, READ_SCALE_MAX);
      if (z <= READ_SCALE_MIN + 1e-9) {
        return { scale: 1, cx: width / 2, cy: height / 2 };
      }
      return { ...rv, scale: z };
    });
  }, [width, height]);

  const readFit = useCallback(() => {
    setReadView({ scale: 1, cx: width / 2, cy: height / 2 });
  }, [width, height]);

  const onViewportWheel = useCallback(
    (e: React.WheelEvent) => {
      if (!canEdit) {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.00075);
        const f = clamp(factor, 0.94, 1.065);
        setReadView((rv) => {
          const z = clamp(rv.scale * f, READ_SCALE_MIN, READ_SCALE_MAX);
          if (z <= READ_SCALE_MIN + 1e-9) {
            return { scale: 1, cx: width / 2, cy: height / 2 };
          }
          return { ...rv, scale: z };
        });
        return;
      }
      if (e.ctrlKey) {
        e.preventDefault();
        setZoom((z) => clamp(z - e.deltaY * 0.002, ZOOM_MIN, ZOOM_MAX));
      }
    },
    [canEdit, width, height]
  );

  const canvasInner = (
    <>
      <rect x={0} y={0} width={width} height={height} fill="#1a1d2e" stroke="var(--line)" strokeWidth={1} />
      {allObjects.map((o) => {
        const isSelected = selectedId === o.id;
        const isLocked = o.isLocked;
        const strokeDefault = isLocked ? "var(--muted)" : isSelected ? "var(--accent)" : "var(--line)";
        const sw = isSelected ? 2 : 1;
        const structuralFill = "rgba(245, 185, 33,0.2)";
        const cx = o.width / 2;
        const cy = o.height / 2;
        const rot = `translate(${o.x}, ${o.y}) rotate(${o.rotation} ${cx} ${cy})`;

        if (o.type === "POLYGON") {
          const { points, style } = parseObjectMeta(o.metaJson);
          const fill = style?.fill ?? structuralFill;
          const stroke = style?.stroke ?? strokeDefault;
          const strokeW = style?.strokeWidth ?? sw;
          if (points && points.length >= 3) {
            return (
              <path
                key={o.id}
                d={polygonPointsToPathD(points)}
                fill={fill}
                fillOpacity={style?.fillOpacity}
                stroke={stroke}
                strokeWidth={strokeW}
              />
            );
          }
          return (
            <g key={o.id} transform={rot}>
              <rect
                x={0}
                y={0}
                width={o.width}
                height={o.height}
                fill={fill}
                fillOpacity={style?.fillOpacity}
                stroke={stroke}
                strokeWidth={strokeW}
                strokeDasharray={isLocked ? "4 4" : undefined}
              />
            </g>
          );
        }

        if (o.type === "ELLIPSE") {
          const { style } = parseObjectMeta(o.metaJson);
          const w = o.width;
          const h = o.height;
          return (
            <g key={o.id} transform={rot}>
              <ellipse
                cx={w / 2}
                cy={h / 2}
                rx={w / 2}
                ry={h / 2}
                fill={style?.fill ?? structuralFill}
                fillOpacity={style?.fillOpacity}
                stroke={style?.stroke ?? strokeDefault}
                strokeWidth={style?.strokeWidth ?? sw}
              />
            </g>
          );
        }

        if (o.type === "RECT") {
          const { style } = parseObjectMeta(o.metaJson);
          return (
            <g key={o.id} transform={rot}>
              <rect
                x={0}
                y={0}
                width={o.width}
                height={o.height}
                fill={style?.fill ?? structuralFill}
                fillOpacity={style?.fillOpacity}
                stroke={style?.stroke ?? strokeDefault}
                strokeWidth={style?.strokeWidth ?? sw}
              />
            </g>
          );
        }

        if (o.type === "LABEL") {
          const fs = parseLabelFontSize(o.metaJson);
          const w = o.width;
          const h = o.height;
          const ty = Math.max(fs, (h + fs * 0.5) / 2 - 2);
          return (
            <g key={o.id} transform={rot}>
              <text x={0} y={ty} fill="var(--text)" fontSize={fs}>
                {o.label ?? ""}
              </text>
            </g>
          );
        }

        const fill =
          o.type === "OBSTACLE_RECT"
            ? "rgba(248,113,113,0.25)"
            : o.type === "TABLE"
              ? "rgba(34,197,94,0.2)"
              : structuralFill;
        const stroke = strokeDefault;
        return (
          <g key={o.id} transform={rot}>
            <rect
              x={0}
              y={0}
              width={o.width}
              height={o.height}
              fill={fill}
              stroke={stroke}
              strokeWidth={sw}
              strokeDasharray={isLocked ? "4 4" : undefined}
            />
            {o.type === "TABLE" && (
              <text x={4} y={o.height / 2 + 4} fill="var(--text)" fontSize={12}>
                {o.venueTable?.code ?? newTableCodes[o.id] ?? "T"}
              </text>
            )}
            {isSelected && !isLocked && (
              <>
                {(["nw", "ne", "sw", "se"] as const).map((h) => {
                  const hx = h === "nw" || h === "sw" ? 0 : o.width;
                  const hy = h === "nw" || h === "ne" ? 0 : o.height;
                  return <circle key={h} cx={hx} cy={hy} r={HANDLE_R} fill="var(--accent)" />;
                })}
              </>
            )}
          </g>
        );
      })}
    </>
  );

  const readScaleClamped = clamp(readView.scale, READ_SCALE_MIN, READ_SCALE_MAX);
  const readZoomLabel =
    readScaleClamped <= READ_SCALE_MIN + 1e-9 ? "Adatta" : `${Math.round(readScaleClamped * 100)}%`;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-4)",
        width: "100%",
        ...(canEdit ? { flex: "1 1 0%", minHeight: 0 } : {}),
      }}
    >
      {canEdit && (
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
          <button type="button" className="btn small" onClick={() => setZoom((z) => Math.max(ZOOM_MIN, z - 0.1))}>−</button>
          <span style={{ minWidth: "3rem" }}>{Math.round(zoom * 100)}%</span>
          <button type="button" className="btn small" onClick={() => setZoom((z) => Math.min(ZOOM_MAX, z + 0.1))}>+</button>
          <button type="button" className="btn small" onClick={() => addObject("TABLE")}>Tavolo</button>
          <button type="button" className="btn small" onClick={() => addObject("LABEL")}>Etichetta</button>
          <button type="button" className="btn small" onClick={() => addObject("OBSTACLE_RECT")}>Ostacolo</button>
          {selectedId && (
            <button type="button" className="btn small" onClick={deleteSelected} style={{ color: "var(--error)" }}>
              Elimina
            </button>
          )}
          <button type="button" className="btn primary" onClick={save} disabled={saving}>
            {saving ? "Salvataggio…" : "Salva"}
          </button>
          {saveError && <span style={{ color: "var(--error)" }}>{saveError}</span>}
        </div>
      )}

      {selectedObj?.type === "TABLE" && canEdit && (
        <div style={{ padding: "var(--space-2)", background: "var(--surface)", borderRadius: "var(--r-m)", maxWidth: 320 }}>
          <label style={{ display: "block", marginBottom: 4 }}>Codice tavolo</label>
          <input
            type="text"
            value={newTableCodes[selectedObj.id] ?? selectedObj.venueTable?.code ?? ""}
            onChange={(e) => setNewTableCodes((c) => ({ ...c, [selectedObj.id]: e.target.value }))}
            placeholder="es. T1"
            style={{ padding: "var(--space-1) var(--space-2)", width: "100%", marginBottom: "var(--space-2)" }}
          />
        </div>
      )}

      <div
        ref={viewportRef}
        style={{
          overflow: "hidden",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: "var(--r-m)",
          position: "relative",
          boxSizing: "border-box",
          ...(canEdit
            ? {
                flex: 1,
                minHeight: 400,
              }
            : {
                height: READ_VIEWER_HEIGHT_CSS,
                flex: "0 0 auto",
                padding: READ_VIEWER_INSET_PX,
              }),
          cursor: !canEdit
            ? readZoomToolActive
              ? "zoom-in"
              : readScaleClamped > READ_SCALE_MIN + 1e-9
                ? readDragging
                  ? "grabbing"
                  : "grab"
                : undefined
            : undefined,
          touchAction:
            !canEdit && (readZoomToolActive || readScaleClamped > READ_SCALE_MIN + 1e-9)
              ? "none"
              : undefined,
        }}
        onPointerDown={onViewportPointerDown}
        onPointerMove={onViewportPointerMove}
        onPointerUp={onViewportPointerUp}
        onPointerCancel={onViewportPointerCancel}
        onWheel={onViewportWheel}
      >
        {!canEdit && (
          <div
            role="toolbar"
            aria-label="Controlli zoom piantina"
            style={{
              position: "absolute",
              right: 16,
              top: 16,
              zIndex: 2,
              display: "inline-flex",
              alignItems: "center",
              height: 32,
              border: "1px solid var(--line)",
              borderRadius: 999,
              background: "color-mix(in srgb, var(--bg-elev) 96%, transparent)",
              boxShadow: "0 10px 32px rgba(0, 0, 0, 0.45)",
              backdropFilter: "blur(12px)",
              WebkitBackdropFilter: "blur(12px)",
              overflow: "hidden",
              fontFamily: "inherit",
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={readZoomOut}
              disabled={readScaleClamped <= READ_SCALE_MIN + 1e-9}
              aria-label="Riduci zoom"
              title="Zoom out"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 32,
                height: 32,
                background: "transparent",
                border: "none",
                color: "var(--muted)",
                cursor: readScaleClamped <= READ_SCALE_MIN + 1e-9 ? "default" : "pointer",
                opacity: readScaleClamped <= READ_SCALE_MIN + 1e-9 ? 0.4 : 1,
                fontFamily: "inherit",
              }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={readFit}
              title="Adatta al riquadro"
              aria-label={
                readScaleClamped <= READ_SCALE_MIN + 1e-9
                  ? "Adatta al riquadro"
                  : `Zoom ${Math.round(readScaleClamped * 100)}%, click per adattare`
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                height: 32,
                minWidth: 56,
                padding: "0 10px",
                fontSize: 12,
                fontWeight: 600,
                color: "var(--text)",
                background: "transparent",
                border: "none",
                borderLeft: "1px solid var(--line)",
                borderRight: "1px solid var(--line)",
                cursor: "pointer",
                fontVariantNumeric: "tabular-nums",
                fontFamily: "inherit",
              }}
            >
              {readZoomLabel}
            </button>
            <button
              type="button"
              onClick={readZoomIn}
              disabled={readScaleClamped >= READ_SCALE_MAX - 1e-9}
              aria-label="Aumenta zoom"
              title="Zoom in"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 32,
                height: 32,
                background: "transparent",
                border: "none",
                color: "var(--muted)",
                cursor: readScaleClamped >= READ_SCALE_MAX - 1e-9 ? "default" : "pointer",
                opacity: readScaleClamped >= READ_SCALE_MAX - 1e-9 ? 0.4 : 1,
                fontFamily: "inherit",
              }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        )}
        <svg
          ref={canEdit ? undefined : readSvgRef}
          width="100%"
          height="100%"
          style={{ display: "block", minHeight: 0 }}
          viewBox={canEdit ? undefined : readOnlyViewBox ?? `0 0 ${width} ${height}`}
          preserveAspectRatio={canEdit ? undefined : "xMidYMid meet"}
        >
          {canEdit ? (
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>{canvasInner}</g>
          ) : (
            canvasInner
          )}
        </svg>
      </div>
    </div>
  );
}
