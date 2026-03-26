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

type HitResult =
  | { kind: "vertex"; objectId: string; vertexIndex: number }
  | { kind: "edge"; objectId: string; edgeIndex: number }
  | { kind: "movePolygon"; objectId: string }
  | { kind: "resize"; objectId: string; handle: "nw" | "ne" | "sw" | "se" }
  | { kind: "drag"; objectId: string }
  | { kind: "drawPolygon" }
  | { kind: "canvas" }
  | { kind: "resizeBackground"; corner: "nw" | "ne" | "sw" | "se" }
  | { kind: "dragBackground" };

type ToolMode = "select" | "rect" | "ellipse" | "label" | "polygon" | "background";

function getLabelFrame(label: DocumentObjectLabel): { w: number; h: number } {
  const raw = label as unknown as { w?: number; h?: number };
  return {
    w: Math.max(80, Number(raw.w ?? LABEL_DEFAULT_W)),
    h: Math.max(24, Number(raw.h ?? LABEL_DEFAULT_H)),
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
  if (!bg.url || bg.locked) return null;
  const r = 8 / zoom;
  const corners: ("nw" | "ne" | "sw" | "se")[] = ["nw", "ne", "sw", "se"];
  const [x0, y0, x1, y1] = [bg.x, bg.y, bg.x + bg.w, bg.y + bg.h];
  const points = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  for (let i = 0; i < 4; i++) {
    const [cx, cy] = points[i];
    if (Math.hypot(world.x - cx, world.y - cy) <= r) return { kind: "resizeBackground", corner: corners[i] };
  }
  if (world.x >= x0 && world.x <= x1 && world.y >= y0 && world.y <= y1) return { kind: "dragBackground" };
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
    if (o.type === "LABEL") {
      const { w, h } = getLabelFrame(o);
      if (selectedId === o.id) {
        const handles: ("nw" | "ne" | "sw" | "se")[] = ["nw", "ne", "sw", "se"];
        const coords = [[o.x, o.y], [o.x + w, o.y], [o.x + w, o.y + h], [o.x, o.y + h]];
        for (let hi = 0; hi < 4; hi++) {
          const [cx, cy] = coords[hi];
          if (Math.hypot(world.x - cx, world.y - cy) <= HANDLE_WORLD + 1) {
            return { kind: "resize", objectId: o.id, handle: handles[hi] };
          }
        }
      }
      if (world.x >= o.x && world.x <= o.x + w && world.y >= o.y && world.y <= o.y + h)
        return { kind: "drag", objectId: o.id };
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
        const left = o.x, top = o.y, right = o.x + w, bottom = o.y + h;
        if (selectedId === o.id) {
          const handles: ("nw" | "ne" | "sw" | "se")[] = ["nw", "ne", "sw", "se"];
          const coords = [[left, top], [right, top], [right, bottom], [left, bottom]];
          for (let hi = 0; hi < 4; hi++) {
            const [cx, cy] = coords[hi];
            if (Math.hypot(world.x - cx, world.y - cy) <= HANDLE_WORLD) return { kind: "resize", objectId: o.id, handle: handles[hi] };
          }
        }
        if (world.x >= left && world.x <= right && world.y >= top && world.y <= bottom)
          return { kind: "drag", objectId: o.id };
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
};

export const FloorPlanTemplateEditor = forwardRef<FloorPlanTemplateEditorHandle, Props>(
  function FloorPlanTemplateEditor({ templateId, initialDocument, onSave }, ref) {
    const [doc, setDoc] = useState<FloorPlanDocument>(() => ({ ...initialDocument }));
    const [zoom, setZoom] = useState(1);
    const [pan] = useState({ x: 0, y: 0 });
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

    const updateObject = useCallback(
    (id: string, patch: Partial<DocumentObject>) => {
      setDoc((d) => ({
        ...d,
        objects: d.objects.map((o) => (o.id === id ? clampObject({ ...o, ...patch } as DocumentObject, d.canvas.w, d.canvas.h) : o)),
      }));
    },
    []
  );

    const updateBackground = useCallback((patch: Partial<DocumentBackground>) => {
    setDoc((d) => ({
      ...d,
      background: {
        ...d.background,
        ...patch,
        w: patch.w ?? d.background.w,
        h: patch.h ?? d.background.h,
      },
    }));
  }, []);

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

    const updateLabelFrame = useCallback((id: string, patch: { w?: number; h?: number }) => {
      setDoc((d) => ({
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
      }));
    }, []);

    const createAtPoint = useCallback(
      (tool: ToolMode, x: number, y: number) => {
        if (tool === "rect") {
          const id = crypto.randomUUID();
          setDoc((d) => ({
            ...d,
            objects: [
              ...d.objects,
              { id, type: "SHAPE", kind: "RECT", x, y, w: 120, h: 80, rotation: 0 } as DocumentObjectShape,
            ],
          }));
          setSelectedId(id);
          setSelectedPanel("object");
          return;
        }
        if (tool === "ellipse") {
          const id = crypto.randomUUID();
          setDoc((d) => ({
            ...d,
            objects: [
              ...d.objects,
              { id, type: "SHAPE", kind: "ELLIPSE", x, y, w: 120, h: 80, rotation: 0 } as DocumentObjectShape,
            ],
          }));
          setSelectedId(id);
          setSelectedPanel("object");
          return;
        }
        if (tool === "label") {
          const id = crypto.randomUUID();
          const initialText = "Nuova label";
          setDoc((d) => ({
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
      []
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
        setDoc((d) => ({
          ...d,
          objects: [...d.objects, { id, type: "SHAPE", kind: "POLYGON", x: 0, y: 0, points: clamped } as DocumentObjectShape],
        }));
        setSelectedId(id);
        setPolygonDrawingPoints(null);
        setSelectedPanel("object");
        setActiveTool("select");
      },
      [doc.canvas.h, doc.canvas.w, polygonDrawingPoints]
    );

    const interactionRef = useRef<{
    mode: string;
    targetId?: string;
    startWorld?: { x: number; y: number };
    startSnapshot?: unknown;
    vertexIndex?: number;
    edgeIndex?: number;
    handle?: string;
    backgroundCorner?: string;
  }>({ mode: "idle" });

    const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      const world = getCanvasPoint(e);
      const bg = doc.background;
      if (editingLabelId) setEditingLabelId(null);
      const bgHit = hitTestBackground(world, bg, zoom);
      if (bgHit) {
        setSelectedPanel("background");
        setSelectedId(null);
        if (bgHit.kind === "resizeBackground") {
          interactionRef.current = { mode: "resizeBackground", startWorld: world, startSnapshot: { x: bg.x, y: bg.y, w: bg.w, h: bg.h }, backgroundCorner: bgHit.corner };
        } else {
          interactionRef.current = { mode: "dragBackground", startWorld: world, startSnapshot: { x: bg.x, y: bg.y } };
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

      if (activeTool === "rect" || activeTool === "ellipse" || activeTool === "label") {
        createAtPoint(activeTool, world.x, world.y);
        setActiveTool("select");
        e.preventDefault();
        return;
      }

      if (polygonDrawingPoints !== null) {
        const constrained = polygonDrawingPoints.length === 0 ? world : constrainPoint(polygonDrawingPoints[polygonDrawingPoints.length - 1], world, e.shiftKey);
        setPolygonDrawingPoints((prev) => [...(prev ?? []), constrained]);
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
      if (hit.kind === "drag" || hit.kind === "movePolygon") {
        const o = doc.objects.find((x) => x.id === hit.objectId);
        if (o) {
          setSelectedId(o.id);
          setSelectedPanel("object");
          interactionRef.current = { mode: "drag", targetId: o.id, startWorld: world, startSnapshot: o.type === "SHAPE" && o.kind === "POLYGON" && o.points ? o.points.map((p) => ({ ...p })) : { x: (o as DocumentObjectShape).x, y: (o as DocumentObjectShape).y } };
        }
        e.currentTarget.setPointerCapture(e.pointerId);
      } else if (hit.kind === "resize" && doc.objects.find((x) => x.id === hit.objectId)) {
        const o = doc.objects.find((x) => x.id === hit.objectId);
        if (!o) return;
        setSelectedId(o.id);
        setSelectedPanel("object");
        if (o.type === "LABEL") {
          const frame = getLabelFrame(o);
          interactionRef.current = {
            mode: "resize",
            targetId: o.id,
            handle: hit.handle,
            startWorld: world,
            startSnapshot: { startLeft: o.x, startTop: o.y, startW: frame.w, startH: frame.h, isLabel: true },
          };
        } else {
          interactionRef.current = {
            mode: "resize",
            targetId: o.id,
            handle: hit.handle,
            startWorld: world,
            startSnapshot: { startLeft: o.x, startTop: o.y, startW: o.w ?? 60, startH: o.h ?? 24 },
          };
        }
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
        interactionRef.current = { mode: hit.kind === "vertex" ? "moveVertex" : "moveEdge", targetId: hit.objectId, vertexIndex: "vertexIndex" in hit ? hit.vertexIndex : undefined, edgeIndex: "edgeIndex" in hit ? hit.edgeIndex : undefined, startWorld: world };
        const o = doc.objects.find((x) => x.id === hit.objectId) as DocumentObjectShape;
        if (o.points) interactionRef.current.startSnapshot = o.points.map((p) => ({ ...p }));
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    [doc, selectedId, zoom, getCanvasPoint, polygonDrawingPoints, activeTool, finishPolygon, createAtPoint, editingLabelId, updateObject]
  );

    const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const world = getCanvasPoint(e);
      const hover = hitTest(world, doc.objects, selectedId, false);
      if (hover.kind === "drag" || hover.kind === "movePolygon" || hover.kind === "resize") {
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
            updateObject(o.id, { points: clamped });
          } else {
            const snap = cur.startSnapshot as { x: number; y: number };
            updateObject(o.id, { x: snap.x + delta.x, y: snap.y + delta.y });
          }
        }
      } else if (cur.mode === "resize" && cur.targetId && cur.handle && cur.startWorld && cur.startSnapshot) {
        const snap = cur.startSnapshot as { startLeft: number; startTop: number; startW: number; startH: number; isLabel?: boolean };
        const dx = world.x - cur.startWorld.x, dy = world.y - cur.startWorld.y;
        let left = snap.startLeft, top = snap.startTop, w = Math.max(20, snap.startW), h = Math.max(20, snap.startH);
        switch (cur.handle) {
          case "se": w = Math.max(20, snap.startW + dx); h = Math.max(20, snap.startH + dy); break;
          case "sw": left = snap.startLeft + dx; w = Math.max(20, snap.startW - dx); h = Math.max(20, snap.startH + dy); break;
          case "ne": top = snap.startTop + dy; w = Math.max(20, snap.startW + dx); h = Math.max(20, snap.startH - dy); break;
          case "nw": left = snap.startLeft + dx; top = snap.startTop + dy; w = Math.max(20, snap.startW - dx); h = Math.max(20, snap.startH - dy); break;
        }
        if (snap.isLabel) {
          updateObject(cur.targetId, { x: left, y: top });
          updateLabelFrame(cur.targetId, { w, h });
        } else {
          updateObject(cur.targetId, { x: left, y: top, w, h });
        }
      } else if (cur.mode === "moveVertex" && cur.targetId && cur.vertexIndex !== undefined && Array.isArray(cur.startSnapshot)) {
        const pts = (cur.startSnapshot as { x: number; y: number }[]).map((p, i) => (i === cur.vertexIndex ? { x: p.x + world.x - (cur.startWorld!.x), y: p.y + world.y - (cur.startWorld!.y) } : p));
        const clamped = clampPolygonPoints(pts, doc.canvas.w, doc.canvas.h);
        updateObject(cur.targetId, { points: clamped });
      } else if (cur.mode === "moveEdge" && cur.targetId && cur.edgeIndex !== undefined && Array.isArray(cur.startSnapshot)) {
        const pts = cur.startSnapshot as { x: number; y: number }[];
        const n = pts.length;
        const i = cur.edgeIndex, j = (i + 1) % n;
        const delta = { x: world.x - cur.startWorld!.x, y: world.y - cur.startWorld!.y };
        const newPts = pts.map((p, idx) => (idx === i || idx === j) ? { x: p.x + delta.x, y: p.y + delta.y } : p);
        const clamped = clampPolygonPoints(newPts, doc.canvas.w, doc.canvas.h);
        updateObject(cur.targetId, { points: clamped });
      } else if (cur.mode === "dragBackground" && cur.startWorld && cur.startSnapshot) {
        const snap = cur.startSnapshot as { x: number; y: number };
        const delta = { x: world.x - cur.startWorld.x, y: world.y - cur.startWorld.y };
        updateBackground({ x: snap.x + delta.x, y: snap.y + delta.y });
      } else if (cur.mode === "resizeBackground" && cur.startWorld && cur.startSnapshot && cur.backgroundCorner) {
        const snap = cur.startSnapshot as { x: number; y: number; w: number; h: number };
        const min = 50;
        let x = snap.x, y = snap.y, w = snap.w, h = snap.h;
        switch (cur.backgroundCorner) {
          case "nw": x = world.x; y = world.y; w = Math.max(min, snap.x + snap.w - world.x); h = Math.max(min, snap.y + snap.h - world.y); break;
          case "ne": y = world.y; w = Math.max(min, world.x - snap.x); h = Math.max(min, snap.y + snap.h - world.y); break;
          case "sw": x = world.x; w = Math.max(min, snap.x + snap.w - world.x); h = Math.max(min, world.y - snap.y); break;
          case "se": w = Math.max(min, world.x - snap.x); h = Math.max(min, world.y - snap.y); break;
        }
        updateBackground({ x, y, w, h });
      }
    },
    [doc, getCanvasPoint, updateObject, updateBackground, updateLabelFrame]
  );

    const handlePointerUp = useCallback((e: React.PointerEvent) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    interactionRef.current = { mode: "idle" };
  }, []);

    const handleDoubleClick = useCallback(
      (e: React.MouseEvent) => {
        const world = getCanvasPoint(e);
        const hit = hitTest(world, doc.objects, selectedId, false);
        if (hit.kind === "drag") {
          const o = doc.objects.find((x) => x.id === hit.objectId);
          if (o?.type === "LABEL") {
            setSelectedId(o.id);
            setEditingOriginalText(o.text);
            setEditingLabelId(o.id);
            setSelectedPanel("object");
          }
        }
      },
      [doc.objects, getCanvasPoint, selectedId]
    );

    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        const isTypingContext =
          target != null &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable ||
            target.closest("input, textarea, [contenteditable='true']") != null);
        if (isTypingContext) return;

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
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [selectedId, editingLabelId, polygonDrawingPoints, finishPolygon]);

    useEffect(() => {
      setDoc({ ...initialDocument });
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
      };
      reader.readAsDataURL(file);
    };

    return (
    <div className={styles.shell}>
      <aside className={styles.leftTools}>
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === "select" ? styles.toolButtonActive : ""}`}
          title="Selezione"
          onClick={() => {
            setPolygonDrawingPoints(null);
            setActiveTool("select");
          }}
        >
          Sel
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === "rect" ? styles.toolButtonActive : ""}`}
          title="Rettangolo"
          onClick={() => setActiveTool("rect")}
        >
          Rect
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === "ellipse" ? styles.toolButtonActive : ""}`}
          title="Ellisse"
          onClick={() => setActiveTool("ellipse")}
        >
          Ell
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === "polygon" ? styles.toolButtonDrawing : ""}`}
          title="Poligono"
          onClick={polygonDrawingPoints ? () => finishPolygon() : startPolygon}
        >
          Poly
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === "label" ? styles.toolButtonActive : ""}`}
          title="Etichetta"
          onClick={() => setActiveTool("label")}
        >
          Label
        </button>
        <button
          type="button"
          className={`${styles.toolButton} ${selectedPanel === "background" ? styles.toolButtonActive : ""}`}
          title="Background"
          onClick={() => {
            setSelectedId(null);
            setSelectedPanel("background");
            setActiveTool("background");
          }}
        >
          Bg
        </button>
      </aside>

      <section className={styles.centerStage}>
        <div className={styles.workspaceBar}>
          <button type="button" className="btn small" onClick={() => setZoom((z) => Math.max(0.25, z - 0.1))}>
            -
          </button>
          <span style={{ minWidth: "4rem" }}>{Math.round(zoom * 100)}%</span>
          <button type="button" className="btn small" onClick={() => setZoom((z) => Math.min(2, z + 0.1))}>
            +
          </button>
          {polygonDrawingPoints ? (
            <button type="button" className="btn small" onClick={() => setPolygonDrawingPoints(null)}>
              Annulla poligono
            </button>
          ) : null}
          {onSave ? (
            <button type="button" className="btn primary small" onClick={handleSave} disabled={saving}>
              {saving ? "Salvataggio..." : "Salva"}
            </button>
          ) : null}
          {saveError && <span style={{ color: "var(--error, #f87171)", fontSize: 12 }}>{saveError}</span>}
          {activeTool === "polygon" || polygonDrawingPoints ? (
            <span className={styles.workspaceHint}>Invio o doppio click: chiudi • Esc: annulla • Alt+click edge: nuovo vertice</span>
          ) : null}
        </div>

        <div
          ref={viewportRef}
          className={`${styles.viewport} ${activeTool !== "select" ? styles.cursorCrosshair : ""} ${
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
              <rect x={0} y={0} width={doc.canvas.w} height={doc.canvas.h} fill="#1a1d2e" stroke="var(--line)" strokeWidth={1} />
              {doc.background.url && (
                <image
                  href={doc.background.url}
                  x={doc.background.x}
                  y={doc.background.y}
                  width={doc.background.w}
                  height={doc.background.h}
                  opacity={doc.background.opacity}
                />
              )}
              {doc.objects.map((o) => {
                if (o.type === "LABEL") {
                  return (
                    <g key={o.id} transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation ?? 0})`}>
                      {editingLabelId === o.id ? (
                        <foreignObject x={0} y={-2} width={getLabelFrame(o).w} height={Math.max(34, getLabelFrame(o).h)}>
                          <input
                            className={styles.inlineInput}
                            autoFocus
                            value={o.text}
                            onChange={(ev) => updateObject(o.id, { text: ev.target.value } as Partial<DocumentObject>)}
                            onBlur={() => {
                              setEditingLabelId(null);
                              setEditingOriginalText(null);
                            }}
                            onKeyDown={(ev) => {
                              if (ev.key === "Enter") {
                                setEditingLabelId(null);
                                setEditingOriginalText(null);
                              }
                              if (ev.key === "Escape") {
                                if (editingOriginalText != null) {
                                  updateObject(o.id, { text: editingOriginalText } as Partial<DocumentObject>);
                                }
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
                            width={getLabelFrame(o).w + 6}
                            height={getLabelFrame(o).h + 6}
                            fill="none"
                            stroke={selectedId === o.id ? "var(--accent)" : "#9ca3af"}
                            strokeWidth={selectedId === o.id ? 2 : 1.25}
                            strokeDasharray={selectedId === o.id ? undefined : "3 3"}
                          />
                          {selectedId === o.id
                            ? [
                                [0, 0],
                                [getLabelFrame(o).w, 0],
                                [getLabelFrame(o).w, getLabelFrame(o).h],
                                [0, getLabelFrame(o).h],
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
                        </>
                      )}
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
                          fill="rgba(212,175,55,0.2)"
                          stroke={selectedId === o.id ? "var(--accent)" : hoveredId === o.id ? "#9ca3af" : "rgba(212,175,55,0.6)"}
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
                      <g key={o.id} transform={`translate(${o.x + w/2}, ${o.y + h/2}) rotate(${o.rotation ?? 0}) translate(${-w/2}, ${-h/2})`}>
                        <ellipse
                          cx={w/2}
                          cy={h/2}
                          rx={w/2}
                          ry={h/2}
                          fill="rgba(212,175,55,0.2)"
                          stroke={isSelected ? "var(--accent)" : hoveredId === o.id ? "#9ca3af" : "var(--accent)"}
                          strokeWidth={isSelected ? 2.4 : 1.7}
                        />
                        {isSelected && [["nw",0,0],["ne",w,0],["sw",0,h],["se",w,h]].map(([handle, cx, cy]) => (
                          <circle key={String(handle)} cx={cx} cy={cy} r={HANDLE_WORLD} fill="#f5d26a" stroke="#0b0f17" strokeWidth={2} />
                        ))}
                      </g>
                    );
                  }
                  return (
                    <g key={o.id} transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation ?? 0})`}>
                      <rect
                        x={0}
                        y={0}
                        width={w}
                        height={h}
                        fill="rgba(212,175,55,0.2)"
                        stroke={isSelected ? "var(--accent)" : hoveredId === o.id ? "#9ca3af" : "var(--accent)"}
                        strokeWidth={isSelected ? 2.4 : 1.7}
                      />
                      {isSelected && [["nw",0,0],["ne",w,0],["sw",0,h],["se",w,h]].map(([handle, hx, hy]) => (
                        <circle key={String(handle)} cx={hx} cy={hy} r={HANDLE_WORLD} fill="#f5d26a" stroke="#0b0f17" strokeWidth={2} />
                      ))}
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
                    stroke="#93c5fd"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                  />
                  {polygonDrawingPoints.map((p, i) => (
                    <circle key={`tmp-${i}`} cx={p.x} cy={p.y} r={6} fill="#93c5fd" stroke="#0b0f17" strokeWidth={2} />
                  ))}
                </>
              )}
            </g>
          </svg>
          {(activeTool === "polygon" || polygonDrawingPoints) && (
            <div className={styles.floatingHint}>Disegno poligono attivo</div>
          )}
        </div>
      </section>

      <aside className={styles.inspector}>
        <div className={styles.panelTitle}>Inspector</div>
        <div className={styles.panelSubtle}>Properties panel contestuale</div>
        {!selectedObject && selectedPanel !== "background" && (
          <div className={styles.section}>
            <div className={styles.sectionLabel}>Layout</div>
            <div className={styles.row}>
              <div>
                <label className={styles.fieldLabel}>Canvas W</label>
                <input className={styles.fieldInput} value={doc.canvas.w} readOnly />
              </div>
              <div>
                <label className={styles.fieldLabel}>Canvas H</label>
                <input className={styles.fieldInput} value={doc.canvas.h} readOnly />
              </div>
            </div>
          </div>
        )}

        {selectedPanel === "background" && (
          <div className={styles.section}>
            <div className={styles.sectionLabel}>Background</div>
            <span className={styles.backgroundBadge}>
              {doc.background.url ? "Background presente" : "Nessun background"}
            </span>
            <div className={styles.backgroundActions}>
              <button type="button" className="btn small" onClick={() => bgFileInputRef.current?.click()}>
                Carica background
              </button>
              <button type="button" className="btn small" onClick={() => updateBackground({ url: null })}>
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
              {selectedObject.type === "LABEL" ? "Label" : `Shape ${selectedObject.kind}`}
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
            {selectedObject.type === "LABEL" ? (
              <div style={{ marginTop: 8 }}>
                <label className={styles.fieldLabel}>Testo</label>
                <input
                  className={styles.fieldInput}
                  value={selectedObject.text}
                  onChange={(e) => updateObject(selectedObject.id, { text: e.target.value } as Partial<DocumentObject>)}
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
              <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn small"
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
                  className="btn small"
                  onClick={() => {
                    const pts = selectedObject.points ?? [];
                    if (pts.length <= 3) return;
                    updateObject(selectedObject.id, { points: pts.slice(0, -1) });
                  }}
                >
                  - Vertice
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
