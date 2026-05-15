"use client";

/**
 * Platform-admin floorplan template editor (structure-only: LABEL, RECT, ELLIPSE, POLYGON).
 * Behavioral reference: docs/FLOORPLAN_TEMPLATE_LOGIC.md.
 */

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import styles from "./FloorPlanTemplateEditor.module.css";
import type {
  FloorPlanDocument,
  DocumentObject,
  DocumentObjectShape,
  DocumentObjectLabel,
  DocumentObjectTable,
  DocumentBackground,
} from "@/lib/floorPlanDocument";
import {
  clampObject,
  clampPolygonPoints,
  constrainPoint,
  SAFE_MARGIN,
} from "@/lib/floorPlanDocument";

const HANDLE_WORLD = 5;
const POLYGON_HANDLE_RADIUS_WORLD = 4;
const POLYGON_EDGE_HIT_THRESHOLD_WORLD = 7;
const LABEL_DEFAULT_W = 220;
const LABEL_DEFAULT_H = 30;
const ROTATE_HANDLE_OFFSET_WORLD = 20;
const ROTATE_HANDLE_RADIUS_WORLD = 6;

type HitResult =
  | { kind: "vertex"; objectId: string; vertexIndex: number }
  | { kind: "edge"; objectId: string; edgeIndex: number }
  | { kind: "movePolygon"; objectId: string }
  | { kind: "resize"; objectId: string; handle: "nw" | "ne" | "sw" | "se" }
  | { kind: "rotate"; objectId: string }
  | { kind: "drag"; objectId: string }
  | { kind: "drawPolygon" }
  | { kind: "canvas" }
  | { kind: "resizeBackground"; corner: "nw" | "ne" | "sw" | "se" }
  | { kind: "dragBackground" };

type ToolMode = "select" | "rect" | "ellipse" | "label" | "polygon" | "background";
type ResizeCorner = "nw" | "ne" | "sw" | "se";

const HISTORY_LIMIT = 80;

function cloneDoc(doc: FloorPlanDocument): FloorPlanDocument {
  return JSON.parse(JSON.stringify(doc)) as FloorPlanDocument;
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.isContentEditable ||
    el.closest("input, textarea, [contenteditable='true']") != null
  );
}

function duplicateObjectWithOffset(object: DocumentObject, offset = 24): DocumentObject {
  if (object.type === "LABEL") {
    return {
      ...object,
      id: crypto.randomUUID(),
      x: object.x + offset,
      y: object.y + offset,
    } as DocumentObjectLabel;
  }
  if (object.type === "TABLE") {
    const base = object.code.trim() || "T";
    return {
      ...object,
      id: crypto.randomUUID(),
      x: object.x + offset,
      y: object.y + offset,
      code: `${base}-copy`,
    } as DocumentObjectTable;
  }
  const shape = object as DocumentObjectShape;
  if (shape.kind === "POLYGON" && shape.points) {
    return {
      ...shape,
      id: crypto.randomUUID(),
      points: shape.points.map((p) => ({ x: p.x + offset, y: p.y + offset })),
    };
  }
  return {
    ...shape,
    id: crypto.randomUUID(),
    x: shape.x + offset,
    y: shape.y + offset,
  };
}

function resizeFromCorner(
  rect: { x: number; y: number; w: number; h: number },
  corner: ResizeCorner,
  pointer: { x: number; y: number },
  minW: number,
  minH: number
): { x: number; y: number; w: number; h: number } {
  const right = rect.x + rect.w;
  const bottom = rect.y + rect.h;

  if (corner === "se") {
    const w = Math.max(minW, pointer.x - rect.x);
    const h = Math.max(minH, pointer.y - rect.y);
    return { x: rect.x, y: rect.y, w, h };
  }
  if (corner === "sw") {
    const x = Math.min(pointer.x, right - minW);
    const w = right - x;
    const h = Math.max(minH, pointer.y - rect.y);
    return { x, y: rect.y, w, h };
  }
  if (corner === "ne") {
    const y = Math.min(pointer.y, bottom - minH);
    const h = bottom - y;
    const w = Math.max(minW, pointer.x - rect.x);
    return { x: rect.x, y, w, h };
  }
  const x = Math.min(pointer.x, right - minW);
  const y = Math.min(pointer.y, bottom - minH);
  return { x, y, w: right - x, h: bottom - y };
}

function getLabelFrame(label: DocumentObjectLabel): { w: number; h: number } {
  const raw = label as unknown as { w?: number; h?: number };
  return {
    w: Math.max(80, Number(raw.w ?? LABEL_DEFAULT_W)),
    h: Math.max(24, Number(raw.h ?? LABEL_DEFAULT_H)),
  };
}

function radFromDeg(deg: number): number {
  return (deg * Math.PI) / 180;
}

function degFromRad(rad: number): number {
  return (rad * 180) / Math.PI;
}

function normalizeDeg(deg: number): number {
  let d = deg % 360;
  if (d <= -180) d += 360;
  if (d > 180) d -= 360;
  return d;
}

function getRectLikeMetrics(
  o: DocumentObject
): { x: number; y: number; w: number; h: number; rot: number } | null {
  if (o.type === "LABEL") {
    const f = getLabelFrame(o);
    return { x: o.x, y: o.y, w: f.w, h: f.h, rot: o.rotation ?? 0 };
  }
  if (o.type === "TABLE") {
    const w = Math.max(20, o.w ?? 60);
    const h = Math.max(20, o.h ?? 60);
    return { x: o.x, y: o.y, w, h, rot: o.rotation ?? 0 };
  }
  if (o.type === "SHAPE" && o.kind !== "POLYGON") {
    const w = Math.max(20, o.w ?? 60);
    const h = Math.max(20, o.h ?? 24);
    return { x: o.x, y: o.y, w, h, rot: o.rotation ?? 0 };
  }
  return null;
}

function worldToLocalPoint(
  world: { x: number; y: number },
  m: { x: number; y: number; w: number; h: number; rot: number }
): { x: number; y: number } {
  const cx = m.x + m.w / 2;
  const cy = m.y + m.h / 2;
  const dx = world.x - cx;
  const dy = world.y - cy;
  const a = -radFromDeg(m.rot);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  return { x: rx + m.w / 2, y: ry + m.h / 2 };
}

function rotateVec(x: number, y: number, deg: number): { x: number; y: number } {
  const a = radFromDeg(deg);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return {
    x: x * cos - y * sin,
    y: x * sin + y * cos,
  };
}

function pointInPolygon(world: { x: number; y: number }, pts: { x: number; y: number }[]): boolean {
  let inside = false;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
    if (yi > world.y !== yj > world.y && world.x < ((xj - xi) * (world.y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distanceToSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.sqrt(dx * dx + dy * dy) || 1e-6;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (len * len)));
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  return Math.sqrt((p.x - proj.x) ** 2 + (p.y - proj.y) ** 2);
}

function hitTestBackground(
  world: { x: number; y: number },
  bg: DocumentBackground,
  zoom: number
): { kind: "resizeBackground"; corner: "nw" | "ne" | "sw" | "se" } | { kind: "dragBackground" } | null {
  if (!bg.url) return null;
  const r = 8 / zoom;
  const corners: ("nw" | "ne" | "se" | "sw")[] = ["nw", "ne", "se", "sw"];
  const [x0, y0, x1, y1] = [bg.x, bg.y, bg.x + bg.w, bg.y + bg.h];
  const points = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  for (let i = 0; i < 4; i++) {
    const [cx, cy] = points[i];
    if (!bg.locked && Math.hypot(world.x - cx, world.y - cy) <= r) return { kind: "resizeBackground", corner: corners[i] };
  }
  if (!bg.locked && world.x >= x0 && world.x <= x1 && world.y >= y0 && world.y <= y1) return { kind: "dragBackground" };
  return null;
}

function hitTest(
  world: { x: number; y: number },
  objects: DocumentObject[],
  selectedId: string | null,
  isDrawingPolygon: boolean
): HitResult {
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i];
    const rect = getRectLikeMetrics(o);
    if (rect && selectedId === o.id) {
      const local = worldToLocalPoint(world, rect);
      const rhx = rect.w / 2;
      const rhy = -ROTATE_HANDLE_OFFSET_WORLD;
      if (Math.hypot(local.x - rhx, local.y - rhy) <= ROTATE_HANDLE_RADIUS_WORLD + 1) {
        return { kind: "rotate", objectId: o.id };
      }
    }
    if (o.type === "LABEL") {
      const { w, h } = getLabelFrame(o);
      if (selectedId === o.id) {
        const handles: ("nw" | "ne" | "se" | "sw")[] = ["nw", "ne", "se", "sw"];
        const m = { x: o.x, y: o.y, w, h, rot: o.rotation ?? 0 };
        const local = worldToLocalPoint(world, m);
        const coords = [[0, 0], [w, 0], [w, h], [0, h]];
        for (let hi = 0; hi < 4; hi++) {
          const [cx, cy] = coords[hi]!;
          if (Math.hypot(local.x - cx, local.y - cy) <= HANDLE_WORLD + 1) {
            return { kind: "resize", objectId: o.id, handle: handles[hi] };
          }
        }
      }
      {
        const m = { x: o.x, y: o.y, w, h, rot: o.rotation ?? 0 };
        const local = worldToLocalPoint(world, m);
        if (local.x >= 0 && local.x <= w && local.y >= 0 && local.y <= h) {
          return { kind: "drag", objectId: o.id };
        }
      }
    }
    if (o.type === "TABLE") {
      const w = Math.max(20, o.w ?? 60);
      const h = Math.max(20, o.h ?? 60);
      if (selectedId === o.id) {
        const handles: ("nw" | "ne" | "se" | "sw")[] = ["nw", "ne", "se", "sw"];
        const m = { x: o.x, y: o.y, w, h, rot: o.rotation ?? 0 };
        const local = worldToLocalPoint(world, m);
        const coords = [[0, 0], [w, 0], [w, h], [0, h]];
        for (let hi = 0; hi < 4; hi++) {
          const [cx, cy] = coords[hi]!;
          if (Math.hypot(local.x - cx, local.y - cy) <= HANDLE_WORLD)
            return { kind: "resize", objectId: o.id, handle: handles[hi] };
        }
      }
      {
        const m = { x: o.x, y: o.y, w, h, rot: o.rotation ?? 0 };
        const local = worldToLocalPoint(world, m);
        if (local.x >= 0 && local.x <= w && local.y >= 0 && local.y <= h) {
          return { kind: "drag", objectId: o.id };
        }
      }
    }
    if (o.type === "SHAPE") {
      if (o.kind === "POLYGON" && o.points && o.points.length >= 3) {
        if (selectedId === o.id) {
          for (let v = 0; v < o.points.length; v++) {
            const p = o.points[v];
            if (Math.hypot(world.x - p.x, world.y - p.y) <= POLYGON_HANDLE_RADIUS_WORLD)
              return { kind: "vertex", objectId: o.id, vertexIndex: v };
          }
          for (let e = 0; e < o.points.length; e++) {
            const a = o.points[e], b = o.points[(e + 1) % o.points.length];
            if (distanceToSegment(world, a, b) <= POLYGON_EDGE_HIT_THRESHOLD_WORLD)
              return { kind: "edge", objectId: o.id, edgeIndex: e };
          }
          if (pointInPolygon(world, o.points)) return { kind: "movePolygon", objectId: o.id };
        } else if (pointInPolygon(world, o.points)) return { kind: "drag", objectId: o.id };
      } else {
        const w = Math.max(20, o.w ?? 60), h = Math.max(20, o.h ?? 24);
        if (selectedId === o.id) {
          const handles: ("nw" | "ne" | "se" | "sw")[] = ["nw", "ne", "se", "sw"];
          const m = { x: o.x, y: o.y, w, h, rot: o.rotation ?? 0 };
          const local = worldToLocalPoint(world, m);
          const coords = [[0, 0], [w, 0], [w, h], [0, h]];
          for (let hi = 0; hi < 4; hi++) {
            const [cx, cy] = coords[hi]!;
            if (Math.hypot(local.x - cx, local.y - cy) <= HANDLE_WORLD)
              return { kind: "resize", objectId: o.id, handle: handles[hi] };
          }
        }
        {
          const m = { x: o.x, y: o.y, w, h, rot: o.rotation ?? 0 };
          const local = worldToLocalPoint(world, m);
          if (local.x >= 0 && local.x <= w && local.y >= 0 && local.y <= h) {
            return { kind: "drag", objectId: o.id };
          }
        }
      }
    }
  }
  if (isDrawingPolygon) return { kind: "drawPolygon" };
  return { kind: "canvas" };
}

export type FloorPlanTemplateEditorHandle = {
  getDocument: () => FloorPlanDocument;
};

type Props = {
  /** When set, resets local editor state when this value changes (e.g. template id). */
  templateId?: string;
  initialDocument: FloorPlanDocument;
  /** If omitted, the "Salva" button is hidden (e.g. global layout create flow uses Crea layout + ref). */
  onSave?: (doc: FloorPlanDocument) => Promise<void>;
  /** Slot opzionale per controlli aggiuntivi che devono apparire affianco alla toolbar bottom-center. */
  bottomDockExtras?: React.ReactNode;
};

export const FloorPlanTemplateEditor = forwardRef<FloorPlanTemplateEditorHandle, Props>(
  function FloorPlanTemplateEditor({ templateId, initialDocument, onSave, bottomDockExtras }, ref) {
    const [doc, setDoc] = useState<FloorPlanDocument>(() => ({ ...initialDocument }));
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [activeTool, setActiveTool] = useState<ToolMode>("select");
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [polygonDrawingPoints, setPolygonDrawingPoints] = useState<{ x: number; y: number }[] | null>(null);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [selectedPanel, setSelectedPanel] = useState<"none" | "background" | "object">("none");
    const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
    const [editingOriginalText, setEditingOriginalText] = useState<string | null>(null);
    const [hoveredId, setHoveredId] = useState<string | null>(null);
    const viewportRef = useRef<HTMLDivElement>(null);
    const bgFileInputRef = useRef<HTMLInputElement>(null);
    const clipboardRef = useRef<DocumentObject | null>(null);
    const historyPastRef = useRef<FloorPlanDocument[]>([]);
    const historyFutureRef = useRef<FloorPlanDocument[]>([]);
    const isHistoryRestoreRef = useRef(false);
    const labelTextEditBeforeDocRef = useRef<FloorPlanDocument | null>(null);
    const selectedObject = selectedId ? doc.objects.find((o) => o.id === selectedId) ?? null : null;

    const getCanvasPoint = useCallback(
      (e: { clientX: number; clientY: number }) => {
        const el = viewportRef.current;
        if (!el) return { x: 0, y: 0 };
        const rect = el.getBoundingClientRect();
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;
        return {
          x: (localX - pan.x) / zoom,
          y: (localY - pan.y) / zoom,
        };
      },
      [pan, zoom]
    );

    const pushHistory = useCallback((previous: FloorPlanDocument) => {
      if (isHistoryRestoreRef.current) return;
      historyPastRef.current = [...historyPastRef.current, cloneDoc(previous)].slice(-HISTORY_LIMIT);
      historyFutureRef.current = [];
    }, []);

    const beginLabelTextEdit = useCallback(() => {
      if (!labelTextEditBeforeDocRef.current) {
        labelTextEditBeforeDocRef.current = cloneDoc(doc);
      }
    }, [doc]);

    const commitLabelTextEdit = useCallback(() => {
      const before = labelTextEditBeforeDocRef.current;
      labelTextEditBeforeDocRef.current = null;
      if (!before) return;
      if (JSON.stringify(before) !== JSON.stringify(doc)) {
        pushHistory(before);
      }
    }, [doc, pushHistory]);

    const withHistory = useCallback(
      (mutate: (current: FloorPlanDocument) => FloorPlanDocument) => {
        setDoc((current) => {
          const next = mutate(current);
          pushHistory(current);
          return next;
        });
      },
      [pushHistory]
    );

    const updateObject = useCallback(
      (id: string, patch: Partial<DocumentObject>) => {
        withHistory((d) => ({
          ...d,
          objects: d.objects.map((o) =>
            o.id === id ? clampObject({ ...o, ...patch } as DocumentObject, d.canvas.w, d.canvas.h) : o
          ),
        }));
      },
      [withHistory]
    );

    const updateObjectNoHistory = useCallback((id: string, patch: Partial<DocumentObject>) => {
      setDoc((d) => ({
        ...d,
        objects: d.objects.map((o) => (o.id === id ? ({ ...o, ...patch } as DocumentObject) : o)),
      }));
    }, []);

    const updateBackground = useCallback(
      (patch: Partial<DocumentBackground>, recordHistory = true) => {
        const updater = (d: FloorPlanDocument) => ({
          ...d,
          background: {
            ...d.background,
            ...patch,
            w: patch.w ?? d.background.w,
            h: patch.h ?? d.background.h,
          },
        });
        if (recordHistory) withHistory(updater);
        else setDoc(updater);
      },
      [withHistory]
    );

    const handleSave = useCallback(async () => {
    if (!onSave) return;
    setSaveError(null);
    setSaving(true);
    try {
      await onSave(doc);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Salvataggio fallito");
    } finally {
      setSaving(false);
    }
  }, [doc, onSave]);

    useImperativeHandle(ref, () => ({ getDocument: () => doc }), [doc]);

    const updateLabelFrame = useCallback(
      (id: string, patch: { w?: number; h?: number }, recordHistory = true) => {
        const updater = (d: FloorPlanDocument) => ({
          ...d,
          objects: d.objects.map((o) => {
            if (o.id !== id || o.type !== "LABEL") return o;
            const current = getLabelFrame(o);
            return {
              ...o,
              ...(patch.w != null ? { w: Math.max(80, patch.w) } : { w: current.w }),
              ...(patch.h != null ? { h: Math.max(24, patch.h) } : { h: current.h }),
            } as DocumentObject;
          }),
        });
        if (recordHistory) withHistory(updater);
        else setDoc(updater);
      },
      [withHistory]
    );

    const createAtPoint = useCallback(
      (tool: ToolMode, x: number, y: number, w?: number, h?: number) => {
        if (tool === "rect") {
          const id = crypto.randomUUID();
          const W = w && w >= 5 ? w : 120;
          const H = h && h >= 5 ? h : 80;
          withHistory((d) => ({
            ...d,
            objects: [
              ...d.objects,
              { id, type: "SHAPE", kind: "RECT", x, y, w: W, h: H, rotation: 0 } as DocumentObjectShape,
            ],
          }));
          setSelectedId(id);
          setSelectedPanel("object");
          return;
        }
        if (tool === "ellipse") {
          const id = crypto.randomUUID();
          const W = w && w >= 5 ? w : 120;
          const H = h && h >= 5 ? h : 80;
          withHistory((d) => ({
            ...d,
            objects: [
              ...d.objects,
              { id, type: "SHAPE", kind: "ELLIPSE", x, y, w: W, h: H, rotation: 0 } as DocumentObjectShape,
            ],
          }));
          setSelectedId(id);
          setSelectedPanel("object");
          return;
        }
        if (tool === "label") {
          const id = crypto.randomUUID();
          const initialText = "Nuova label";
          withHistory((d) => ({
            ...d,
            objects: [
              ...d.objects,
              { id, type: "LABEL", x, y, text: initialText, fontSize: 16 } as DocumentObjectLabel,
            ],
          }));
          setSelectedId(id);
          setEditingOriginalText(initialText);
          setEditingLabelId(id);
          setSelectedPanel("object");
          return;
        }
      },
      [withHistory]
    );

    const startPolygon = useCallback(() => {
      setPolygonDrawingPoints([]);
      setSelectedId(null);
      setSelectedPanel("none");
      setActiveTool("polygon");
    }, []);

    const finishPolygon = useCallback(
      (points?: { x: number; y: number }[]) => {
        const pts = points ?? polygonDrawingPoints;
        if (!pts || pts.length < 3) return;
        const clamped = clampPolygonPoints(pts, doc.canvas.w, doc.canvas.h);
        const id = crypto.randomUUID();
        withHistory((d) => ({
          ...d,
          objects: [...d.objects, { id, type: "SHAPE", kind: "POLYGON", x: 0, y: 0, points: clamped } as DocumentObjectShape],
        }));
        setSelectedId(id);
        setPolygonDrawingPoints(null);
        setSelectedPanel("object");
        setActiveTool("select");
      },
      [doc.canvas.h, doc.canvas.w, polygonDrawingPoints, withHistory]
    );

    const interactionRef = useRef<{
      mode: "idle" | "drag" | "resize" | "rotate" | "moveVertex" | "moveEdge" | "resizeBackground" | "dragBackground";
      targetId?: string;
      startWorld?: { x: number; y: number };
      startSnapshot?: unknown;
      beforeDoc?: FloorPlanDocument;
      vertexIndex?: number;
      edgeIndex?: number;
      handle?: ResizeCorner;
      backgroundCorner?: ResizeCorner;
      // rotate-only
      rotateCenter?: { x: number; y: number };
      startRotationDeg?: number;
      startAngleDeg?: number;
    }>({ mode: "idle" });

    /**
     * Zoom tool (Photoshop-style scrubby zoom): tutti i dati per mantenere
     * il world point sotto il cursore iniziale fermo durante il drag.
     */
    const zoomDragRef = useRef<{
      startX: number;          // clientX iniziale (per delta zoom)
      startZoom: number;
      startPan: { x: number; y: number };
      localX: number;          // localX iniziale (rispetto al viewport)
      localY: number;
      worldX: number;          // world point sotto il cursore iniziale
      worldY: number;
    } | null>(null);

    /**
     * Hand tool (Space tenuto premuto, Photoshop/Figma-style): pan del canvas trascinando.
     * Non è un ToolMode (non appare in toolbar), è un modo temporaneo modale alla tastiera.
     */
    const [isHandToolActive, setIsHandToolActive] = useState(false);
    /** Zoom tool (Z tenuto premuto): scrubby zoom Photoshop-style. Stesso pattern di Space. */
    const [isZoomToolActive, setIsZoomToolActive] = useState(false);
    const panDragRef = useRef<{
      startClientX: number;
      startClientY: number;
      startPan: { x: number; y: number };
    } | null>(null);

    /**
     * Drag-to-create (Figma-style): per rect/ellipse, click + drag definisce dimensioni.
     * Hold Shift = mantiene proporzione 1:1.
     */
    const createDragRef = useRef<{ tool: "rect" | "ellipse"; startX: number; startY: number } | null>(null);
    const [drawingShape, setDrawingShape] = useState<
      | { tool: "rect" | "ellipse"; x: number; y: number; w: number; h: number }
      | null
    >(null);

    const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;

      // Hand tool (M tenuto premuto): pan del canvas trascinando.
      if (isHandToolActive) {
        panDragRef.current = {
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPan: { ...pan },
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
      }

      // Zoom tool (Z tenuto premuto, Photoshop-style): tieni premuto + trascina orizzontale.
      // Salviamo il world point sotto il cursore per ancorare lo zoom a quel punto.
      if (isZoomToolActive) {
        const el = viewportRef.current;
        const rect = el?.getBoundingClientRect();
        const localX = rect ? e.clientX - rect.left : 0;
        const localY = rect ? e.clientY - rect.top : 0;
        const worldX = (localX - pan.x) / zoom;
        const worldY = (localY - pan.y) / zoom;
        zoomDragRef.current = {
          startX: e.clientX,
          startZoom: zoom,
          startPan: { ...pan },
          localX,
          localY,
          worldX,
          worldY,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
      }

      const world = getCanvasPoint(e);
      const bg = doc.background;
      const allowBackgroundInteraction = activeTool === "background";
      if (editingLabelId) setEditingLabelId(null);
      if (
        allowBackgroundInteraction &&
        bg.url &&
        world.x >= bg.x &&
        world.x <= bg.x + bg.w &&
        world.y >= bg.y &&
        world.y <= bg.y + bg.h
      ) {
        setSelectedPanel("background");
        setSelectedId(null);
        if (bg.locked) return;
      }
      const bgHit = allowBackgroundInteraction ? hitTestBackground(world, bg, zoom) : null;
      if (bgHit) {
        setSelectedPanel("background");
        setSelectedId(null);
        if (bgHit.kind === "resizeBackground") {
          interactionRef.current = {
            mode: "resizeBackground",
            startWorld: world,
            startSnapshot: { x: bg.x, y: bg.y, w: bg.w, h: bg.h },
            backgroundCorner: bgHit.corner,
            beforeDoc: cloneDoc(doc),
          };
        } else {
          interactionRef.current = {
            mode: "dragBackground",
            startWorld: world,
            startSnapshot: { x: bg.x, y: bg.y },
            beforeDoc: cloneDoc(doc),
          };
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      if (activeTool === "polygon" || polygonDrawingPoints !== null) {
        const base = polygonDrawingPoints ?? [];
        const constrained = base.length === 0 ? world : constrainPoint(base[base.length - 1], world, e.shiftKey);
        const next = [...base, constrained];
        if (e.detail >= 2 && next.length >= 3) {
          finishPolygon(next);
        } else {
          setPolygonDrawingPoints(next);
        }
        e.preventDefault();
        return;
      }

      // Drag-to-create Figma-style per rect/ellipse: registriamo start, preview live, finalizziamo on up.
      if (activeTool === "rect" || activeTool === "ellipse") {
        createDragRef.current = { tool: activeTool, startX: world.x, startY: world.y };
        setDrawingShape({ tool: activeTool, x: world.x, y: world.y, w: 0, h: 0 });
        e.currentTarget.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
      }
      // Label: click → crea label di default + entra in edit testo, torna a select dopo.
      if (activeTool === "label") {
        createAtPoint("label", world.x, world.y);
        setActiveTool("select");
        e.preventDefault();
        return;
      }

      const hit = hitTest(world, doc.objects, selectedId, false);
      if (hit.kind === "canvas") {
        setSelectedId(null);
        setSelectedPanel("none");
        return;
      }
      if (hit.kind === "drawPolygon") return;
      if (hit.kind === "rotate") {
        const o = doc.objects.find((x) => x.id === hit.objectId);
        if (!o) return;
        const m = getRectLikeMetrics(o);
        if (!m) return;
        const center = { x: m.x + m.w / 2, y: m.y + m.h / 2 };
        const startAngleDeg = degFromRad(Math.atan2(world.y - center.y, world.x - center.x));
        interactionRef.current = {
          mode: "rotate",
          targetId: o.id,
          startWorld: world,
          rotateCenter: center,
          startRotationDeg: m.rot ?? 0,
          startAngleDeg,
          beforeDoc: cloneDoc(doc),
        };
        setSelectedId(o.id);
        setSelectedPanel("object");
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      if (hit.kind === "drag" || hit.kind === "movePolygon") {
        const o = doc.objects.find((x) => x.id === hit.objectId);
        if (o) {
          setSelectedId(o.id);
          setSelectedPanel("object");
          interactionRef.current = {
            mode: "drag",
            targetId: o.id,
            startWorld: world,
            startSnapshot:
              o.type === "SHAPE" && o.kind === "POLYGON" && o.points
                ? o.points.map((p) => ({ ...p }))
                : { x: o.x, y: o.y },
            beforeDoc: cloneDoc(doc),
          };
        }
        e.currentTarget.setPointerCapture(e.pointerId);
      } else if (hit.kind === "resize" && doc.objects.find((x) => x.id === hit.objectId)) {
        const o = doc.objects.find((x) => x.id === hit.objectId);
        if (!o) return;
        setSelectedId(o.id);
        setSelectedPanel("object");
        const m = getRectLikeMetrics(o);
        if (!m) return;
        const cornersLocal = {
          nw: { x: 0, y: 0 },
          ne: { x: m.w, y: 0 },
          sw: { x: 0, y: m.h },
          se: { x: m.w, y: m.h },
        } as const;
        const oppositeByHandle = {
          nw: "se",
          ne: "sw",
          sw: "ne",
          se: "nw",
        } as const;
        const opposite = oppositeByHandle[hit.handle];
        const oppositeLocal = cornersLocal[opposite];
        const c = { x: m.x + m.w / 2, y: m.y + m.h / 2 };
        const vec = { x: oppositeLocal.x - m.w / 2, y: oppositeLocal.y - m.h / 2 };
        const rvec = rotateVec(vec.x, vec.y, m.rot);
        const anchorWorld = { x: c.x + rvec.x, y: c.y + rvec.y };
        interactionRef.current = {
          mode: "resize",
          targetId: o.id,
          handle: hit.handle,
          startWorld: world,
          startSnapshot: {
            startLeft: m.x,
            startTop: m.y,
            startW: m.w,
            startH: m.h,
            startRot: m.rot,
            anchorWorld,
            isLabel: o.type === "LABEL",
            minW: o.type === "LABEL" ? 80 : 20,
            minH: o.type === "LABEL" ? 24 : 20,
          },
          beforeDoc: cloneDoc(doc),
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      } else if (hit.kind === "vertex" || hit.kind === "edge") {
        if (hit.kind === "edge" && e.altKey) {
          const o = doc.objects.find((x) => x.id === hit.objectId);
          if (o?.type === "SHAPE" && o.kind === "POLYGON" && o.points) {
            const next = [...o.points];
            next.splice(hit.edgeIndex + 1, 0, world);
            updateObject(o.id, { points: clampPolygonPoints(next, doc.canvas.w, doc.canvas.h) });
          }
          return;
        }
        setSelectedId(hit.objectId);
        setSelectedPanel("object");
        interactionRef.current = {
          mode: hit.kind === "vertex" ? "moveVertex" : "moveEdge",
          targetId: hit.objectId,
          vertexIndex: "vertexIndex" in hit ? hit.vertexIndex : undefined,
          edgeIndex: "edgeIndex" in hit ? hit.edgeIndex : undefined,
          startWorld: world,
          beforeDoc: cloneDoc(doc),
        };
        const o = doc.objects.find((x) => x.id === hit.objectId) as DocumentObjectShape;
        if (o.points) interactionRef.current.startSnapshot = o.points.map((p) => ({ ...p }));
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    [doc, selectedId, zoom, pan, getCanvasPoint, polygonDrawingPoints, activeTool, finishPolygon, createAtPoint, editingLabelId, updateObject, isHandToolActive, isZoomToolActive]
  );

    const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      // Drag-to-create (rect/ellipse): aggiorna live il rettangolo/ellisse di preview.
      if (createDragRef.current) {
        const world = getCanvasPoint(e);
        const { tool, startX, startY } = createDragRef.current;
        let dx = world.x - startX;
        let dy = world.y - startY;
        // Shift: mantiene proporzione quadrata
        if (e.shiftKey) {
          const m = Math.max(Math.abs(dx), Math.abs(dy));
          dx = dx < 0 ? -m : m;
          dy = dy < 0 ? -m : m;
        }
        const w = Math.abs(dx);
        const h = Math.abs(dy);
        const x = dx < 0 ? startX + dx : startX;
        const y = dy < 0 ? startY + dy : startY;
        setDrawingShape({ tool, x, y, w, h });
        return;
      }

      // Hand tool drag: pan in tempo reale in base al delta cursore.
      if (panDragRef.current) {
        const { startClientX, startClientY, startPan } = panDragRef.current;
        setPan({
          x: startPan.x + (e.clientX - startClientX),
          y: startPan.y + (e.clientY - startClientY),
        });
        return;
      }

      // Zoom tool drag (Photoshop scrubby zoom):
      // - delta orizzontale → variazione zoom in tempo reale
      // - lo zoom è ancorato al world point sotto il cursore INIZIALE (non sempre al centro/origine)
      if (zoomDragRef.current) {
        const { startX, startZoom, localX, localY, worldX, worldY } = zoomDragRef.current;
        const deltaX = e.clientX - startX;
        const next = startZoom + deltaX * 0.005;
        const clamped = Math.max(0.1, Math.min(4, next));
        // Mantiene il world point fisso sotto il punto del click iniziale:
        //   worldX = (localX - pan.x) / zoom  →  pan.x = localX - worldX * zoom
        const newPanX = localX - worldX * clamped;
        const newPanY = localY - worldY * clamped;
        setZoom(clamped);
        setPan({ x: newPanX, y: newPanY });
        return;
      }

      const world = getCanvasPoint(e);
      const hover = hitTest(world, doc.objects, selectedId, false);
      if (
        hover.kind === "drag" ||
        hover.kind === "movePolygon" ||
        hover.kind === "resize" ||
        hover.kind === "rotate"
      ) {
        setHoveredId(hover.objectId);
      } else if (hover.kind === "vertex" || hover.kind === "edge") {
        setHoveredId(hover.objectId);
      } else {
        setHoveredId(null);
      }
      const cur = interactionRef.current;
      if (cur.mode === "drag" && cur.targetId && cur.startWorld && cur.startSnapshot) {
        const delta = { x: world.x - cur.startWorld.x, y: world.y - cur.startWorld.y };
        const o = doc.objects.find((x) => x.id === cur.targetId);
        if (o) {
          if (o.type === "SHAPE" && o.kind === "POLYGON" && Array.isArray(cur.startSnapshot)) {
            const newPoints = (cur.startSnapshot as { x: number; y: number }[]).map((p) => ({ x: p.x + delta.x, y: p.y + delta.y }));
            const clamped = clampPolygonPoints(newPoints, doc.canvas.w, doc.canvas.h);
            updateObjectNoHistory(o.id, { points: clamped });
          } else {
            const snap = cur.startSnapshot as { x: number; y: number };
            updateObjectNoHistory(o.id, { x: snap.x + delta.x, y: snap.y + delta.y });
          }
        }
      } else if (cur.mode === "resize" && cur.targetId && cur.handle && cur.startWorld && cur.startSnapshot) {
        const snap = cur.startSnapshot as {
          startLeft: number;
          startTop: number;
          startW: number;
          startH: number;
          startRot: number;
          anchorWorld: { x: number; y: number };
          isLabel?: boolean;
          minW: number;
          minH: number;
        };
        // Delta nel sistema locale (non ruotato) dell'oggetto, dall'anchor.
        const vWorld = { x: world.x - snap.anchorWorld.x, y: world.y - snap.anchorWorld.y };
        const inv = rotateVec(vWorld.x, vWorld.y, -snap.startRot);
        const minW = snap.minW;
        const minH = snap.minH;
        let w = snap.startW;
        let h = snap.startH;
        switch (cur.handle as ResizeCorner) {
          case "se":
            w = Math.max(minW, inv.x);
            h = Math.max(minH, inv.y);
            break;
          case "sw":
            w = Math.max(minW, -inv.x);
            h = Math.max(minH, inv.y);
            break;
          case "ne":
            w = Math.max(minW, inv.x);
            h = Math.max(minH, -inv.y);
            break;
          case "nw":
            w = Math.max(minW, -inv.x);
            h = Math.max(minH, -inv.y);
            break;
        }
        // Shift = mantieni proporzione originale (1:1 nei casi quadrati, comunque l'aspect del momento iniziale)
        if (e.shiftKey && snap.startW > 0 && snap.startH > 0) {
          const aspect = snap.startW / snap.startH;
          if (w / aspect >= h) {
            h = w / aspect;
          } else {
            w = h * aspect;
          }
        }
        // La transform SVG ruota intorno al centro (w/2, h/2): per mantenere l'anchor world FERMO
        // dobbiamo calcolare il next center tenendo conto della rotazione del nuovo bounding box.
        let localAnchorX = 0;
        let localAnchorY = 0;
        switch (cur.handle as ResizeCorner) {
          case "se": localAnchorX = -w / 2; localAnchorY = -h / 2; break; // anchor = nw
          case "sw": localAnchorX = w / 2; localAnchorY = -h / 2; break;  // anchor = ne
          case "ne": localAnchorX = -w / 2; localAnchorY = h / 2; break;  // anchor = sw
          case "nw": localAnchorX = w / 2; localAnchorY = h / 2; break;   // anchor = se
        }
        const anchorOffset = rotateVec(localAnchorX, localAnchorY, snap.startRot);
        const nextCenterX = snap.anchorWorld.x - anchorOffset.x;
        const nextCenterY = snap.anchorWorld.y - anchorOffset.y;
        const nextX = nextCenterX - w / 2;
        const nextY = nextCenterY - h / 2;
        if (snap.isLabel) {
          updateObjectNoHistory(cur.targetId, { x: nextX, y: nextY });
          updateLabelFrame(cur.targetId, { w, h }, false);
        } else {
          updateObjectNoHistory(cur.targetId, { x: nextX, y: nextY, w, h });
        }
      } else if (
        cur.mode === "rotate" &&
        cur.targetId &&
        cur.rotateCenter &&
        typeof cur.startRotationDeg === "number" &&
        typeof cur.startAngleDeg === "number"
      ) {
        const nowAngleDeg = degFromRad(
          Math.atan2(world.y - cur.rotateCenter.y, world.x - cur.rotateCenter.x)
        );
        const delta = normalizeDeg(nowAngleDeg - cur.startAngleDeg);
        let next = cur.startRotationDeg + delta;
        if (e.shiftKey) {
          next = Math.round(next / 15) * 15;
        }
        updateObjectNoHistory(cur.targetId, { rotation: next } as Partial<DocumentObject>);
      } else if (cur.mode === "moveVertex" && cur.targetId && cur.vertexIndex !== undefined && Array.isArray(cur.startSnapshot)) {
        const startPts = cur.startSnapshot as { x: number; y: number }[];
        const idx = cur.vertexIndex!;
        const startVertex = startPts[idx];
        let newVx = startVertex.x + (world.x - cur.startWorld!.x);
        let newVy = startVertex.y + (world.y - cur.startWorld!.y);
        // Shift: snap angolare a multipli di 45° rispetto al vertice precedente nel polygon
        if (e.shiftKey && startPts.length >= 2) {
          const prevIdx = (idx - 1 + startPts.length) % startPts.length;
          const prev = startPts[prevIdx];
          const dx = newVx - prev.x;
          const dy = newVy - prev.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0) {
            const angle = Math.atan2(dy, dx);
            const step = Math.PI / 4; // 45°
            const snapped = Math.round(angle / step) * step;
            newVx = prev.x + Math.cos(snapped) * dist;
            newVy = prev.y + Math.sin(snapped) * dist;
          }
        }
        const pts = startPts.map((p, i) => (i === idx ? { x: newVx, y: newVy } : p));
        const clamped = clampPolygonPoints(pts, doc.canvas.w, doc.canvas.h);
        updateObjectNoHistory(cur.targetId, { points: clamped });
      } else if (cur.mode === "moveEdge" && cur.targetId && cur.edgeIndex !== undefined && Array.isArray(cur.startSnapshot)) {
        const pts = cur.startSnapshot as { x: number; y: number }[];
        const n = pts.length;
        const i = cur.edgeIndex, j = (i + 1) % n;
        let dx = world.x - cur.startWorld!.x;
        let dy = world.y - cur.startWorld!.y;
        // Shift: snap movimento edge a 0° / 45° / 90° (orizzontale, diagonale, verticale)
        if (e.shiftKey) {
          const dist = Math.hypot(dx, dy);
          if (dist > 0) {
            const angle = Math.atan2(dy, dx);
            const step = Math.PI / 4;
            const snapped = Math.round(angle / step) * step;
            dx = Math.cos(snapped) * dist;
            dy = Math.sin(snapped) * dist;
          }
        }
        const newPts = pts.map((p, idx) => (idx === i || idx === j) ? { x: p.x + dx, y: p.y + dy } : p);
        const clamped = clampPolygonPoints(newPts, doc.canvas.w, doc.canvas.h);
        updateObjectNoHistory(cur.targetId, { points: clamped });
      } else if (cur.mode === "dragBackground" && cur.startWorld && cur.startSnapshot) {
        const snap = cur.startSnapshot as { x: number; y: number };
        const delta = { x: world.x - cur.startWorld.x, y: world.y - cur.startWorld.y };
        updateBackground({ x: snap.x + delta.x, y: snap.y + delta.y }, false);
      } else if (cur.mode === "resizeBackground" && cur.startWorld && cur.startSnapshot && cur.backgroundCorner) {
        const snap = cur.startSnapshot as { x: number; y: number; w: number; h: number };
        const nextBg = resizeFromCorner(
          { x: snap.x, y: snap.y, w: snap.w, h: snap.h },
          cur.backgroundCorner,
          world,
          50,
          50
        );
        updateBackground({ x: nextBg.x, y: nextBg.y, w: nextBg.w, h: nextBg.h }, false);
      }
    },
    [doc, getCanvasPoint, updateObjectNoHistory, updateBackground, updateLabelFrame]
  );

    const handlePointerUp = useCallback((e: React.PointerEvent) => {
      // Drag-to-create finalizzato: oggetto creato + torna a Select (Figma behavior).
      if (createDragRef.current && drawingShape) {
        const { tool, x, y, w, h } = drawingShape;
        createAtPoint(tool, x, y, w, h);
        createDragRef.current = null;
        setDrawingShape(null);
        setActiveTool("select");
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        return;
      }

      // Hand tool: fine pan. Lo stato isHandToolActive resta finché Space è premuto.
      if (panDragRef.current) {
        panDragRef.current = null;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        return;
      }
      // Zoom tool: rilascio mouse → fine drag. Lo strumento resta attivo (Photoshop behavior).
      if (zoomDragRef.current) {
        zoomDragRef.current = null;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        return;
      }
      // Garantiamo il reset dello stato d'interazione PRIMA della release.
      // Se releasePointerCapture lanciasse (capture già perso, pointerId non valido),
      // interactionRef.mode resta "idle" e non rimane bloccato in "drag".
      const before = interactionRef.current.beforeDoc;
      interactionRef.current = { mode: "idle" };
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* pointer capture già perso — non bloccante */
      }
      if (before) {
        if (JSON.stringify(before) !== JSON.stringify(doc)) {
          pushHistory(before);
        }
      }
    }, [pushHistory, doc, drawingShape, createAtPoint]);

    const handleDoubleClick = useCallback(
      (e: React.MouseEvent) => {
        const world = getCanvasPoint(e);
        const hit = hitTest(world, doc.objects, selectedId, false);
        if (hit.kind === "drag") {
          const o = doc.objects.find((x) => x.id === hit.objectId);
          if (o?.type === "LABEL") {
            beginLabelTextEdit();
            setSelectedId(o.id);
            setEditingOriginalText(o.text);
            setEditingLabelId(o.id);
            setSelectedPanel("object");
          }
        }
      },
      [doc.objects, getCanvasPoint, selectedId, beginLabelTextEdit]
    );

    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (isTypingTarget(e.target)) return;
        const cmd = e.metaKey || e.ctrlKey;

        if (cmd && (e.key === "c" || e.key === "C")) {
          if (!selectedId) return;
          const selected = doc.objects.find((o) => o.id === selectedId) ?? null;
          if (!selected) return;
          clipboardRef.current = cloneDoc({ ...doc, objects: [selected] }).objects[0] as DocumentObject;
          e.preventDefault();
          return;
        }
        if (cmd && (e.key === "v" || e.key === "V")) {
          const copied = clipboardRef.current;
          if (!copied) return;
          e.preventDefault();
          withHistory((d) => {
            const duplicated = duplicateObjectWithOffset(copied, 24);
            setSelectedId(duplicated.id);
            setSelectedPanel("object");
            return { ...d, objects: [...d.objects, duplicated] };
          });
          return;
        }
        if (cmd && (e.key === "z" || e.key === "Z")) {
          if (e.shiftKey) {
            const next = historyFutureRef.current.at(-1);
            if (!next) return;
            e.preventDefault();
            isHistoryRestoreRef.current = true;
            historyFutureRef.current = historyFutureRef.current.slice(0, -1);
            historyPastRef.current = [...historyPastRef.current, cloneDoc(doc)].slice(-HISTORY_LIMIT);
            setDoc(cloneDoc(next));
            isHistoryRestoreRef.current = false;
            return;
          }
          const prev = historyPastRef.current.at(-1);
          if (!prev) return;
          e.preventDefault();
          isHistoryRestoreRef.current = true;
          historyPastRef.current = historyPastRef.current.slice(0, -1);
          historyFutureRef.current = [...historyFutureRef.current, cloneDoc(doc)].slice(-HISTORY_LIMIT);
          setDoc(cloneDoc(prev));
          isHistoryRestoreRef.current = false;
          return;
        }
        if (e.ctrlKey && !e.metaKey && (e.key === "y" || e.key === "Y")) {
          const next = historyFutureRef.current.at(-1);
          if (!next) return;
          e.preventDefault();
          isHistoryRestoreRef.current = true;
          historyFutureRef.current = historyFutureRef.current.slice(0, -1);
          historyPastRef.current = [...historyPastRef.current, cloneDoc(doc)].slice(-HISTORY_LIMIT);
          setDoc(cloneDoc(next));
          isHistoryRestoreRef.current = false;
          return;
        }

        if (editingLabelId) {
          if (e.key === "Escape") setEditingLabelId(null);
          return;
        }
        if (e.key === "Delete" || e.key === "Backspace") {
          if (!selectedId) return;
          e.preventDefault();
          setDoc((d) => ({ ...d, objects: d.objects.filter((o) => o.id !== selectedId) }));
          setSelectedId(null);
          setSelectedPanel("none");
          return;
        }
        if (e.key === "Enter" && polygonDrawingPoints && polygonDrawingPoints.length >= 3) {
          e.preventDefault();
          finishPolygon();
        }
        if (e.key === "Escape" && polygonDrawingPoints) {
          setPolygonDrawingPoints(null);
          setActiveTool("select");
        }
        // Hand tool (Space tenuto premuto, Photoshop/Figma-style): non sostituisce
        // activeTool, è modale alla tastiera. preventDefault per evitare lo scroll pagina.
        if ((e.code === "Space" || e.key === " ") && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
          e.preventDefault();
          setIsHandToolActive(true);
          return;
        }
        // Zoom tool (Z tenuto premuto): stesso pattern, scrubby zoom Photoshop. Non in toolbar.
        if ((e.key === "z" || e.key === "Z") && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
          e.preventDefault();
          setIsZoomToolActive(true);
          return;
        }
        // Tool shortcuts (isTypingTarget è già stato controllato all'inizio del listener).
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          if (e.key === "v" || e.key === "V") {
            setActiveTool("select");
            setSelectedPanel("none");
          } else if (e.key === "r" || e.key === "R") {
            setActiveTool("rect");
            setSelectedPanel("none");
          } else if (e.key === "o" || e.key === "O") {
            setActiveTool("ellipse");
            setSelectedPanel("none");
          } else if (e.key === "t" || e.key === "T") {
            setActiveTool("label");
            setSelectedPanel("none");
          } else if (e.key === "p" || e.key === "P") {
            setActiveTool("polygon");
            setSelectedPanel("none");
          } else if (e.key === "b" || e.key === "B") {
            setActiveTool("background");
            setSelectedId(null);
            setSelectedPanel("background");
          }
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === "Space" || e.key === " ") {
          setIsHandToolActive(false);
          panDragRef.current = null;
        }
        if (e.key === "z" || e.key === "Z") {
          setIsZoomToolActive(false);
          zoomDragRef.current = null;
        }
      };
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      return () => {
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
      };
    }, [selectedId, editingLabelId, polygonDrawingPoints, finishPolygon, doc, withHistory]);

    useEffect(() => {
      setDoc({ ...initialDocument });
      historyPastRef.current = [];
      historyFutureRef.current = [];
      clipboardRef.current = null;
      setSelectedId(null);
      setSelectedPanel("none");
      setPolygonDrawingPoints(null);
      setActiveTool("select");
      setEditingLabelId(null);
      setEditingOriginalText(null);
    }, [templateId, initialDocument]);

    const onPickBackgroundFile = (file: File | null) => {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const value = typeof reader.result === "string" ? reader.result : null;
        if (!value) return;
        updateBackground({ url: value, x: 0, y: 0, w: doc.canvas.w, h: doc.canvas.h });
        setSelectedPanel("background");
        setActiveTool("select");
      };
      reader.readAsDataURL(file);
    };

    return (
    <div className={styles.shell}>
      <div className={styles.bottomDock}>
        <aside className={styles.leftTools}>
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === "select" ? styles.toolButtonActive : ""}`}
          title="Selezione (V)"
          aria-label="Selezione"
          onClick={() => {
            setPolygonDrawingPoints(null);
            setActiveTool("select");
            setSelectedPanel("none");
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M5 3l13 8.5-5.5 1.5-2.5 6L5 3z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" fill="currentColor" fillOpacity="0.12" />
          </svg>
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === "rect" ? styles.toolButtonActive : ""}`}
          title="Rettangolo (R)"
          aria-label="Rettangolo"
          onClick={() => {
            setActiveTool("rect");
            setSelectedPanel("none");
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <rect x="4" y="6" width="16" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === "ellipse" ? styles.toolButtonActive : ""}`}
          title="Ellisse (O)"
          aria-label="Ellisse"
          onClick={() => {
            setActiveTool("ellipse");
            setSelectedPanel("none");
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <ellipse cx="12" cy="12" rx="8" ry="6" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === "polygon" ? styles.toolButtonDrawing : ""}`}
          title="Poligono (P) — Invio o doppio click per chiudere, Esc per annullare, Alt+click su edge per nuovo vertice"
          aria-label="Poligono"
          onClick={polygonDrawingPoints ? () => finishPolygon() : startPolygon}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M12 3l8 5-2.5 10h-11L4 8l8-5z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === "label" ? styles.toolButtonActive : ""}`}
          title="Etichetta (T)"
          aria-label="Etichetta"
          onClick={() => {
            setActiveTool("label");
            setSelectedPanel("none");
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M5 5h14M12 5v14M9 19h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${selectedPanel === "background" ? styles.toolButtonActive : ""}`}
          title="Sfondo (B)"
          aria-label="Sfondo"
          onClick={() => {
            setSelectedId(null);
            setSelectedPanel("background");
            setActiveTool("background");
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="9" cy="10" r="1.5" fill="currentColor" />
            <path d="M3 17l5-5 4 4 4-3 5 4" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        </button>
        </aside>
        {bottomDockExtras ? <div className={styles.bottomDockExtras}>{bottomDockExtras}</div> : null}
      </div>

      <section className={styles.centerStage}>
        {/* Zoom pill — floating bottom-right, sempre visibile */}
        <div className={styles.zoomPill} role="group" aria-label="Zoom">
          <button
            type="button"
            className={styles.zoomBtn}
            onClick={() => setZoom((z) => Math.max(0.1, z - 0.1))}
            aria-label="Zoom out"
            title="Zoom out (−)"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            className={styles.zoomValue}
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            title="Ripristina 100%"
            aria-label={`Zoom corrente ${Math.round(zoom * 100)}%, click per resettare a 100%`}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className={styles.zoomBtn}
            onClick={() => setZoom((z) => Math.min(4, z + 0.1))}
            aria-label="Zoom in"
            title="Zoom in (+)"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Error inline (raro): floating in alto */}
        {saveError ? (
          <span className={styles.workspaceError} role="alert" title={saveError}>
            {saveError}
          </span>
        ) : null}

        <div
          ref={viewportRef}
          className={`${styles.viewport} ${
            isHandToolActive
              ? panDragRef.current
                ? styles.cursorGrabbing
                : styles.cursorGrab
              : isZoomToolActive
                ? styles.cursorZoom
                : activeTool !== "select"
                  ? styles.cursorCrosshair
                  : ""
          } ${
            interactionRef.current.mode === "drag" ? styles.cursorMove : ""
          }`}
          onPointerDown={handlePointerDown}
          onDoubleClick={handleDoubleClick}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoveredId(null)}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={(e) => {
            if (e.ctrlKey) {
              e.preventDefault();
              setZoom((z) => Math.max(0.25, Math.min(2, z - e.deltaY * 0.002)));
            }
          }}
        >
          <svg
            width="100%"
            height="100%"
            style={{ display: "block" }}
          >
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              <rect x={0} y={0} width={doc.canvas.w} height={doc.canvas.h} fill="var(--bg-elev)" stroke="var(--line)" strokeWidth={1} />
              {doc.background.url && (
                <>
                  <image
                    href={doc.background.url}
                    x={doc.background.x}
                    y={doc.background.y}
                    width={doc.background.w}
                    height={doc.background.h}
                    opacity={doc.background.opacity}
                  />
                  {selectedPanel === "background" && (
                    <g>
                      <rect
                        x={doc.background.x}
                        y={doc.background.y}
                        width={doc.background.w}
                        height={doc.background.h}
                        fill="none"
                        stroke={doc.background.locked ? "#9ca3af" : "var(--accent)"}
                        strokeWidth={1.6}
                        strokeDasharray={doc.background.locked ? "4 4" : undefined}
                      />
                      {!doc.background.locked
                        ? [
                            [doc.background.x, doc.background.y],
                            [doc.background.x + doc.background.w, doc.background.y],
                            [doc.background.x + doc.background.w, doc.background.y + doc.background.h],
                            [doc.background.x, doc.background.y + doc.background.h],
                          ].map(([cx, cy], idx) => (
                            <circle
                              key={`bg-h-${idx}`}
                              cx={Number(cx)}
                              cy={Number(cy)}
                              r={HANDLE_WORLD}
                              fill="#f5d26a"
                              stroke="#0b0f17"
                              strokeWidth={1.5}
                            />
                          ))
                        : null}
                    </g>
                  )}
                </>
              )}
              {doc.objects.map((o) => {
                if (o.type === "LABEL") {
                  const frame = getLabelFrame(o);
                  return (
                    <g
                      key={o.id}
                      transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation ?? 0} ${frame.w / 2} ${
                        frame.h / 2
                      })`}
                    >
                      {editingLabelId === o.id ? (
                        <foreignObject x={0} y={-2} width={frame.w} height={Math.max(34, frame.h)}>
                          <input
                            className={styles.inlineInput}
                            autoFocus
                            value={o.text}
                            onChange={(ev) => {
                              beginLabelTextEdit();
                              updateObjectNoHistory(o.id, { text: ev.target.value } as Partial<DocumentObject>);
                            }}
                            onBlur={() => {
                              commitLabelTextEdit();
                              setEditingLabelId(null);
                              setEditingOriginalText(null);
                            }}
                            onKeyDown={(ev) => {
                              if (ev.key === "Enter") {
                                commitLabelTextEdit();
                                setEditingLabelId(null);
                                setEditingOriginalText(null);
                              }
                              if (ev.key === "Escape") {
                                if (editingOriginalText != null) {
                                  updateObjectNoHistory(o.id, { text: editingOriginalText } as Partial<DocumentObject>);
                                }
                                labelTextEditBeforeDocRef.current = null;
                                setEditingLabelId(null);
                                setEditingOriginalText(null);
                              }
                            }}
                          />
                        </foreignObject>
                      ) : (
                        <text
                          x={0}
                          y={Math.max(14, (getLabelFrame(o).h + (o.fontSize ?? 14) * 0.5) / 2 - 2)}
                          fill="var(--text)"
                          fontSize={o.fontSize ?? 14}
                        >
                          {o.text}
                        </text>
                      )}
                      {(selectedId === o.id || hoveredId === o.id) && (
                        <>
                          <rect
                            x={-3}
                            y={-3}
                            width={frame.w + 6}
                            height={frame.h + 6}
                            fill="none"
                            stroke={selectedId === o.id ? "var(--accent)" : "#9ca3af"}
                            strokeWidth={selectedId === o.id ? 2 : 1.25}
                            strokeDasharray={selectedId === o.id ? undefined : "3 3"}
                          />
                          {selectedId === o.id
                            ? [
                                [0, 0],
                                [frame.w, 0],
                                [frame.w, frame.h],
                                [0, frame.h],
                              ].map(([hx, hy], idx) => (
                                <circle
                                  key={`lh-${idx}`}
                                  cx={Number(hx)}
                                  cy={Number(hy)}
                                  r={HANDLE_WORLD}
                                  fill="#f5d26a"
                                  stroke="#0b0f17"
                                  strokeWidth={1.5}
                                />
                              ))
                            : null}
                          {selectedId === o.id ? (
                            <>
                              <line
                                x1={frame.w / 2}
                                y1={0}
                                x2={frame.w / 2}
                                y2={-ROTATE_HANDLE_OFFSET_WORLD}
                                stroke="rgba(245,210,106,0.9)"
                                strokeWidth={1.5}
                              />
                              <circle
                                cx={frame.w / 2}
                                cy={-ROTATE_HANDLE_OFFSET_WORLD}
                                r={ROTATE_HANDLE_RADIUS_WORLD}
                                fill="#f5d26a"
                                stroke="#0b0f17"
                                strokeWidth={1.5}
                              />
                              <text
                                x={frame.w / 2}
                                y={-ROTATE_HANDLE_OFFSET_WORLD + 4}
                                textAnchor="middle"
                                fontSize={12}
                                fill="#0b0f17"
                                pointerEvents="none"
                              >
                                ↻
                              </text>
                            </>
                          ) : null}
                        </>
                      )}
                    </g>
                  );
                }
                if (o.type === "TABLE") {
                  const w = Math.max(20, o.w ?? 60);
                  const h = Math.max(20, o.h ?? 60);
                  const isSelected = selectedId === o.id;
                  return (
                    <g key={o.id} transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation ?? 0} ${w / 2} ${h / 2})`}>
                      <rect
                        x={0}
                        y={0}
                        width={w}
                        height={h}
                        fill="rgba(34,197,94,0.18)"
                        stroke={isSelected ? "var(--accent)" : hoveredId === o.id ? "#9ca3af" : "#22c55e"}
                        strokeWidth={isSelected ? 2.4 : 1.7}
                      />
                      <text
                        x={w / 2}
                        y={h / 2}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="var(--text)"
                        fontSize={12}
                      >
                        {o.code}
                      </text>
                      {isSelected &&
                        [
                          ["nw", 0, 0],
                          ["ne", w, 0],
                          ["sw", 0, h],
                          ["se", w, h],
                        ].map(([handle, hx, hy]) => (
                          <circle
                            key={String(handle)}
                            cx={Number(hx)}
                            cy={Number(hy)}
                            r={HANDLE_WORLD}
                            fill="#f5d26a"
                            stroke="#0b0f17"
                            strokeWidth={2}
                          />
                        ))}
                      {isSelected ? (
                        <>
                          <line
                            x1={w / 2}
                            y1={0}
                            x2={w / 2}
                            y2={-ROTATE_HANDLE_OFFSET_WORLD}
                            stroke="rgba(245,210,106,0.9)"
                            strokeWidth={1.5}
                          />
                          <circle
                            cx={w / 2}
                            cy={-ROTATE_HANDLE_OFFSET_WORLD}
                            r={ROTATE_HANDLE_RADIUS_WORLD}
                            fill="#f5d26a"
                            stroke="#0b0f17"
                            strokeWidth={1.5}
                          />
                          <text
                            x={w / 2}
                            y={-ROTATE_HANDLE_OFFSET_WORLD + 4}
                            textAnchor="middle"
                            fontSize={12}
                            fill="#0b0f17"
                            pointerEvents="none"
                          >
                            ↻
                          </text>
                        </>
                      ) : null}
                    </g>
                  );
                }
                if (o.type === "SHAPE") {
                  if (o.kind === "POLYGON" && o.points && o.points.length >= 2) {
                    const d = o.points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ") + " Z";
                    return (
                      <g key={o.id}>
                        <path
                          d={d}
                          fill="rgba(245, 185, 33,0.2)"
                          stroke={selectedId === o.id ? "var(--accent)" : hoveredId === o.id ? "#9ca3af" : "rgba(245, 185, 33,0.6)"}
                          strokeWidth={selectedId === o.id ? 2.4 : 1.7}
                        />
                        {selectedId === o.id && o.points.map((p, i) => (
                          <circle
                            key={i}
                            cx={p.x}
                            cy={p.y}
                            r={POLYGON_HANDLE_RADIUS_WORLD}
                            fill="var(--accent)"
                            stroke="#0b0f17"
                            strokeWidth={2}
                          />
                        ))}
                      </g>
                    );
                  }
                  const w = Math.max(20, o.w ?? 60), h = Math.max(20, o.h ?? 24);
                  const isSelected = selectedId === o.id;
                  if (o.kind === "ELLIPSE") {
                    return (
                      <g key={o.id} transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation ?? 0} ${w / 2} ${h / 2})`}>
                        <ellipse
                          cx={w/2}
                          cy={h/2}
                          rx={w/2}
                          ry={h/2}
                          fill="rgba(245, 185, 33,0.2)"
                          stroke={isSelected ? "var(--accent)" : hoveredId === o.id ? "#9ca3af" : "var(--accent)"}
                          strokeWidth={isSelected ? 2.4 : 1.7}
                        />
                        {isSelected && [["nw",0,0],["ne",w,0],["sw",0,h],["se",w,h]].map(([handle, cx, cy]) => (
                          <circle key={String(handle)} cx={cx} cy={cy} r={HANDLE_WORLD} fill="#f5d26a" stroke="#0b0f17" strokeWidth={2} />
                        ))}
                        {isSelected ? (
                          <>
                            <line
                              x1={w / 2}
                              y1={0}
                              x2={w / 2}
                              y2={-ROTATE_HANDLE_OFFSET_WORLD}
                              stroke="rgba(245,210,106,0.9)"
                              strokeWidth={1.5}
                            />
                            <circle
                              cx={w / 2}
                              cy={-ROTATE_HANDLE_OFFSET_WORLD}
                              r={ROTATE_HANDLE_RADIUS_WORLD}
                              fill="#f5d26a"
                              stroke="#0b0f17"
                              strokeWidth={1.5}
                            />
                            <text
                              x={w / 2}
                              y={-ROTATE_HANDLE_OFFSET_WORLD + 4}
                              textAnchor="middle"
                              fontSize={12}
                              fill="#0b0f17"
                              pointerEvents="none"
                            >
                              ↻
                            </text>
                          </>
                        ) : null}
                      </g>
                    );
                  }
                  return (
                    <g key={o.id} transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation ?? 0} ${w / 2} ${h / 2})`}>
                      <rect
                        x={0}
                        y={0}
                        width={w}
                        height={h}
                        fill="rgba(245, 185, 33,0.2)"
                        stroke={isSelected ? "var(--accent)" : hoveredId === o.id ? "#9ca3af" : "var(--accent)"}
                        strokeWidth={isSelected ? 2.4 : 1.7}
                      />
                      {isSelected && [["nw",0,0],["ne",w,0],["sw",0,h],["se",w,h]].map(([handle, hx, hy]) => (
                        <circle key={String(handle)} cx={hx} cy={hy} r={HANDLE_WORLD} fill="#f5d26a" stroke="#0b0f17" strokeWidth={2} />
                      ))}
                      {isSelected ? (
                        <>
                          <line
                            x1={w / 2}
                            y1={0}
                            x2={w / 2}
                            y2={-ROTATE_HANDLE_OFFSET_WORLD}
                            stroke="rgba(245,210,106,0.9)"
                            strokeWidth={1.5}
                          />
                          <circle
                            cx={w / 2}
                            cy={-ROTATE_HANDLE_OFFSET_WORLD}
                            r={ROTATE_HANDLE_RADIUS_WORLD}
                            fill="#f5d26a"
                            stroke="#0b0f17"
                            strokeWidth={1.5}
                          />
                          <text
                            x={w / 2}
                            y={-ROTATE_HANDLE_OFFSET_WORLD + 4}
                            textAnchor="middle"
                            fontSize={12}
                            fill="#0b0f17"
                            pointerEvents="none"
                          >
                            ↻
                          </text>
                        </>
                      ) : null}
                    </g>
                  );
                }
                return null;
              })}
              {polygonDrawingPoints && polygonDrawingPoints.length > 0 && (
                <>
                  <path
                    d={polygonDrawingPoints.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ")}
                    fill="none"
                    stroke="#f5b921"
                    strokeWidth={2 / zoom}
                    strokeDasharray={`${6 / zoom} ${4 / zoom}`}
                  />
                  {polygonDrawingPoints.map((p, i) => (
                    <circle
                      key={`tmp-${i}`}
                      cx={p.x}
                      cy={p.y}
                      r={4 / zoom}
                      fill="#f5b921"
                      stroke="#0b0a08"
                      strokeWidth={1.5 / zoom}
                    />
                  ))}
                </>
              )}
              {/* Preview rect/ellipse durante drag-to-create */}
              {drawingShape && drawingShape.w > 0 && drawingShape.h > 0 && (
                drawingShape.tool === "rect" ? (
                  <rect
                    x={drawingShape.x}
                    y={drawingShape.y}
                    width={drawingShape.w}
                    height={drawingShape.h}
                    fill="rgba(245, 185, 33, 0.12)"
                    stroke="#f5b921"
                    strokeWidth={1.5 / zoom}
                    strokeDasharray={`${6 / zoom} ${4 / zoom}`}
                    pointerEvents="none"
                  />
                ) : (
                  <ellipse
                    cx={drawingShape.x + drawingShape.w / 2}
                    cy={drawingShape.y + drawingShape.h / 2}
                    rx={drawingShape.w / 2}
                    ry={drawingShape.h / 2}
                    fill="rgba(245, 185, 33, 0.12)"
                    stroke="#f5b921"
                    strokeWidth={1.5 / zoom}
                    strokeDasharray={`${6 / zoom} ${4 / zoom}`}
                    pointerEvents="none"
                  />
                )
              )}
            </g>
          </svg>
          {/* hint poligono rimosso — modalità chiara dal cursore crosshair e dai vertici visibili */}
        </div>
      </section>

      <aside className={styles.inspector}>
        {/* Dimensioni canvas — sempre visibile in fondo all'inspector */}
        <div className={`${styles.section} ${styles.canvasSizeBlock}`}>
          <div className={styles.sectionLabel}>Dimensioni canvas</div>
          <div className={styles.row}>
            <div>
              <label className={styles.fieldLabel} htmlFor="canvas-w">W</label>
              <input
                id="canvas-w"
                type="number"
                className={`${styles.fieldInput} ${styles.noSpinner}`}
                value={doc.canvas.w}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setDoc((d) => ({ ...d, canvas: { ...d.canvas, w: Number.isFinite(v) ? v : d.canvas.w } }));
                }}
              />
            </div>
            <div>
              <label className={styles.fieldLabel} htmlFor="canvas-h">H</label>
              <input
                id="canvas-h"
                type="number"
                className={`${styles.fieldInput} ${styles.noSpinner}`}
                value={doc.canvas.h}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setDoc((d) => ({ ...d, canvas: { ...d.canvas, h: Number.isFinite(v) ? v : d.canvas.h } }));
                }}
              />
            </div>
          </div>
        </div>

        {selectedPanel === "background" && (
          <div className={styles.section}>
            <div className={styles.sectionLabel}>Sfondo</div>
            <div className={styles.backgroundActions}>
              <button type="button" className={styles.inspectorBtn} onClick={() => bgFileInputRef.current?.click()}>
                Carica
              </button>
              <button type="button" className={styles.inspectorBtnGhost} onClick={() => updateBackground({ url: null })}>
                Rimuovi
              </button>
            </div>
            <input
              ref={bgFileInputRef}
              type="file"
              accept="image/*"
              style={{ display: "none" }}
              onChange={(e) => onPickBackgroundFile(e.currentTarget.files?.[0] ?? null)}
            />
            <div className={styles.row} style={{ marginTop: 8 }}>
              <div>
                <label className={styles.fieldLabel}>Opacity</label>
                <input
                  className={styles.fieldInput}
                  type="number"
                  step={0.05}
                  min={0}
                  max={1}
                  value={doc.background.opacity}
                  onChange={(e) => updateBackground({ opacity: Number(e.target.value) || 0 })}
                />
              </div>
              <div>
                <label className={styles.fieldLabel}>Locked</label>
                <input
                  type="checkbox"
                  checked={doc.background.locked}
                  onChange={(e) => updateBackground({ locked: e.target.checked })}
                />
              </div>
            </div>
          </div>
        )}

        {selectedObject && (
          <div className={styles.section}>
            <div className={styles.sectionLabel}>
              {selectedObject.type === "LABEL"
                ? "Label"
                : selectedObject.type === "TABLE"
                  ? "Table"
                  : `Shape ${selectedObject.kind}`}
            </div>
            <div className={styles.row}>
              <div>
                <label className={styles.fieldLabel}>X</label>
                <input
                  className={styles.fieldInput}
                  type="number"
                  value={selectedObject.x}
                  onChange={(e) => updateObject(selectedObject.id, { x: Number(e.target.value) || 0 })}
                />
              </div>
              <div>
                <label className={styles.fieldLabel}>Y</label>
                <input
                  className={styles.fieldInput}
                  type="number"
                  value={selectedObject.y}
                  onChange={(e) => updateObject(selectedObject.id, { y: Number(e.target.value) || 0 })}
                />
              </div>
            </div>
            {selectedObject.type !== "SHAPE" || selectedObject.kind !== "POLYGON" ? (
              <div className={styles.field} style={{ marginTop: 8 }}>
                <label className={styles.fieldLabel}>Rotation (deg)</label>
                <input
                  className={styles.fieldInput}
                  type="number"
                  value={selectedObject.rotation ?? 0}
                  onChange={(e) =>
                    updateObject(selectedObject.id, {
                      rotation: Number(e.target.value) || 0,
                    } as Partial<DocumentObject>)
                  }
                />
              </div>
            ) : null}
            {selectedObject.type === "TABLE" ? (
              <div style={{ marginTop: 8 }}>
                <label className={styles.fieldLabel}>Codice (tavolo operativo)</label>
                <input
                  className={styles.fieldInput}
                  value={selectedObject.code}
                  onChange={(e) =>
                    updateObject(selectedObject.id, { code: e.target.value } as Partial<DocumentObject>)
                  }
                />
                <label className={styles.fieldLabel} style={{ marginTop: 8 }}>
                  Nome
                </label>
                <input
                  className={styles.fieldInput}
                  value={selectedObject.name ?? ""}
                  onChange={(e) =>
                    updateObject(selectedObject.id, { name: e.target.value || undefined } as Partial<DocumentObject>)
                  }
                />
                <label className={styles.fieldLabel} style={{ marginTop: 8 }}>
                  Capienza
                </label>
                <input
                  className={styles.fieldInput}
                  type="number"
                  value={selectedObject.capacity ?? ""}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    updateObject(selectedObject.id, {
                      capacity: Number.isFinite(n) && n > 0 ? Math.round(n) : undefined,
                    } as Partial<DocumentObject>);
                  }}
                />
              </div>
            ) : null}
            {selectedObject.type === "SHAPE" && selectedObject.kind !== "POLYGON" ? (
              <div className={styles.row} style={{ marginTop: 8 }}>
                <div>
                  <label className={styles.fieldLabel}>W</label>
                  <input
                    className={styles.fieldInput}
                    type="number"
                    value={selectedObject.w ?? 60}
                    onChange={(e) => updateObject(selectedObject.id, { w: Number(e.target.value) || 20 })}
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel}>H</label>
                  <input
                    className={styles.fieldInput}
                    type="number"
                    value={selectedObject.h ?? 24}
                    onChange={(e) => updateObject(selectedObject.id, { h: Number(e.target.value) || 20 })}
                  />
                </div>
              </div>
            ) : null}
            {selectedObject.type === "TABLE" ? (
              <div className={styles.row} style={{ marginTop: 8 }}>
                <div>
                  <label className={styles.fieldLabel}>W</label>
                  <input
                    className={styles.fieldInput}
                    type="number"
                    value={selectedObject.w ?? 60}
                    onChange={(e) => updateObject(selectedObject.id, { w: Number(e.target.value) || 20 })}
                  />
                </div>
                <div>
                  <label className={styles.fieldLabel}>H</label>
                  <input
                    className={styles.fieldInput}
                    type="number"
                    value={selectedObject.h ?? 60}
                    onChange={(e) => updateObject(selectedObject.id, { h: Number(e.target.value) || 20 })}
                  />
                </div>
              </div>
            ) : null}
            {selectedObject.type === "LABEL" ? (
              <div style={{ marginTop: 8 }}>
                <label className={styles.fieldLabel}>Testo</label>
                <input
                  className={styles.fieldInput}
                  value={selectedObject.text}
                  onFocus={() => beginLabelTextEdit()}
                  onChange={(e) =>
                    updateObjectNoHistory(selectedObject.id, { text: e.target.value } as Partial<DocumentObject>)
                  }
                  onBlur={() => commitLabelTextEdit()}
                />
                <label className={styles.fieldLabel} style={{ marginTop: 8 }}>
                  Font size
                </label>
                <input
                  className={styles.fieldInput}
                  type="number"
                  value={selectedObject.fontSize ?? 14}
                  onChange={(e) => updateObject(selectedObject.id, { fontSize: Number(e.target.value) || 14 } as Partial<DocumentObject>)}
                />
                <label className={styles.fieldLabel} style={{ marginTop: 8 }}>
                  Frame W
                </label>
                <input
                  className={styles.fieldInput}
                  type="number"
                  value={getLabelFrame(selectedObject).w}
                  onChange={(e) => updateLabelFrame(selectedObject.id, { w: Number(e.target.value) || 80 })}
                />
                <label className={styles.fieldLabel} style={{ marginTop: 8 }}>
                  Frame H
                </label>
                <input
                  className={styles.fieldInput}
                  type="number"
                  value={getLabelFrame(selectedObject).h}
                  onChange={(e) => updateLabelFrame(selectedObject.id, { h: Number(e.target.value) || 24 })}
                />
              </div>
            ) : null}
            {selectedObject.type === "SHAPE" && selectedObject.kind === "POLYGON" ? (
              <div style={{ marginTop: 8, display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={styles.inspectorBtn}
                  title="Aggiungi vertice"
                  onClick={() => {
                    const pts = selectedObject.points ?? [];
                    if (pts.length < 2) return;
                    const a = pts[pts.length - 1];
                    const b = pts[0];
                    const next = [...pts, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }];
                    updateObject(selectedObject.id, { points: clampPolygonPoints(next, doc.canvas.w, doc.canvas.h) });
                  }}
                >
                  + Vertice
                </button>
                <button
                  type="button"
                  className={styles.inspectorBtnGhost}
                  title="Rimuovi ultimo vertice"
                  onClick={() => {
                    const pts = selectedObject.points ?? [];
                    if (pts.length <= 3) return;
                    updateObject(selectedObject.id, { points: pts.slice(0, -1) });
                  }}
                >
                  − Vertice
                </button>
              </div>
            ) : null}
          </div>
        )}
      </aside>
    </div>
    );
  }
);

FloorPlanTemplateEditor.displayName = "FloorPlanTemplateEditor";
