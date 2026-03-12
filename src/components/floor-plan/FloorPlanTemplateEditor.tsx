"use client";

/**
 * Platform-admin floorplan template editor (structure-only: LABEL, RECT, ELLIPSE, POLYGON).
 * Behavioral reference: docs/FLOORPLAN_TEMPLATE_LOGIC.md.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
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
  createEmptyDocument,
  parseDocumentJson,
  documentToJson,
  SAFE_MARGIN,
  DEFAULT_CANVAS_W,
  DEFAULT_CANVAS_H,
} from "@/lib/floorPlanDocument";

const HANDLE_WORLD = 15;
const POLYGON_HANDLE_RADIUS_WORLD = 12;
const POLYGON_EDGE_HIT_THRESHOLD_WORLD = 10;
const LABEL_HIT_W = 200;
const LABEL_HIT_H = 28;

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
  const bgHit = hitTestBackground(world, {} as DocumentBackground, 1);
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i];
    if (o.type === "LABEL") {
      const w = LABEL_HIT_W, h = LABEL_HIT_H;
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

type Props = {
  templateId: string;
  initialDocument: FloorPlanDocument;
  onSave: (doc: FloorPlanDocument) => Promise<void>;
};

export function FloorPlanTemplateEditor({ templateId, initialDocument, onSave }: Props) {
  const [doc, setDoc] = useState<FloorPlanDocument>(() => ({ ...initialDocument }));
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [polygonDrawingPoints, setPolygonDrawingPoints] = useState<{ x: number; y: number }[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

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

  const addRect = () => {
    const id = crypto.randomUUID();
    const x = SAFE_MARGIN;
    const y = SAFE_MARGIN;
    setDoc((d) => ({
      ...d,
      objects: [...d.objects, { id, type: "SHAPE", kind: "RECT", x, y, w: 80, h: 60, rotation: 0 } as DocumentObjectShape],
    }));
    setSelectedId(id);
  };
  const addEllipse = () => {
    const id = crypto.randomUUID();
    setDoc((d) => ({
      ...d,
      objects: [...d.objects, { id, type: "SHAPE", kind: "ELLIPSE", x: SAFE_MARGIN, y: SAFE_MARGIN, w: 80, h: 60, rotation: 0 } as DocumentObjectShape],
    }));
    setSelectedId(id);
  };
  const addLabel = () => {
    const id = crypto.randomUUID();
    setDoc((d) => ({
      ...d,
      objects: [...d.objects, { id, type: "LABEL", x: SAFE_MARGIN, y: SAFE_MARGIN, text: "Etichetta", fontSize: 14 } as DocumentObjectLabel],
    }));
    setSelectedId(id);
  };
  const startPolygon = () => {
    setPolygonDrawingPoints([]);
    setSelectedId(null);
  };
  const finishPolygon = () => {
    const pts = polygonDrawingPoints;
    if (!pts || pts.length < 3) return;
    const clamped = clampPolygonPoints(pts, doc.canvas.w, doc.canvas.h);
    const id = crypto.randomUUID();
    setDoc((d) => ({
      ...d,
      objects: [...d.objects, { id, type: "SHAPE", kind: "POLYGON", x: 0, y: 0, points: clamped } as DocumentObjectShape],
    }));
    setSelectedId(id);
    setPolygonDrawingPoints(null);
  };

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
      const bgHit = hitTestBackground(world, bg, zoom);
      if (bgHit) {
        if (bgHit.kind === "resizeBackground") {
          interactionRef.current = { mode: "resizeBackground", startWorld: world, startSnapshot: { x: bg.x, y: bg.y, w: bg.w, h: bg.h }, backgroundCorner: bgHit.corner };
        } else {
          interactionRef.current = { mode: "dragBackground", startWorld: world, startSnapshot: { x: bg.x, y: bg.y } };
        }
        e.currentTarget.setPointerCapture(e.pointerId);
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
        return;
      }
      if (hit.kind === "drawPolygon") return;
      if (hit.kind === "drag" || hit.kind === "movePolygon") {
        const o = doc.objects.find((x) => x.id === hit.objectId);
        if (o) {
          setSelectedId(o.id);
          interactionRef.current = { mode: "drag", targetId: o.id, startWorld: world, startSnapshot: o.type === "SHAPE" && o.kind === "POLYGON" && o.points ? o.points.map((p) => ({ ...p })) : { x: (o as DocumentObjectShape).x, y: (o as DocumentObjectShape).y } };
        }
        e.currentTarget.setPointerCapture(e.pointerId);
      } else if (hit.kind === "resize" && doc.objects.find((x) => x.id === hit.objectId)) {
        const o = doc.objects.find((x) => x.id === hit.objectId) as DocumentObjectShape;
        setSelectedId(o.id);
        interactionRef.current = { mode: "resize", targetId: o.id, handle: hit.handle, startWorld: world, startSnapshot: { startLeft: o.x, startTop: o.y, startW: o.w ?? 60, startH: o.h ?? 24 } };
        e.currentTarget.setPointerCapture(e.pointerId);
      } else if (hit.kind === "vertex" || hit.kind === "edge") {
        setSelectedId(hit.objectId);
        interactionRef.current = { mode: hit.kind === "vertex" ? "moveVertex" : "moveEdge", targetId: hit.objectId, vertexIndex: "vertexIndex" in hit ? hit.vertexIndex : undefined, edgeIndex: "edgeIndex" in hit ? hit.edgeIndex : undefined, startWorld: world };
        const o = doc.objects.find((x) => x.id === hit.objectId) as DocumentObjectShape;
        if (o.points) interactionRef.current.startSnapshot = o.points.map((p) => ({ ...p }));
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    [doc, selectedId, zoom, getCanvasPoint, polygonDrawingPoints]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const world = getCanvasPoint(e);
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
        const snap = cur.startSnapshot as { startLeft: number; startTop: number; startW: number; startH: number };
        const dx = world.x - cur.startWorld.x, dy = world.y - cur.startWorld.y;
        let left = snap.startLeft, top = snap.startTop, w = Math.max(20, snap.startW), h = Math.max(20, snap.startH);
        switch (cur.handle) {
          case "se": w = Math.max(20, snap.startW + dx); h = Math.max(20, snap.startH + dy); break;
          case "sw": left = snap.startLeft + dx; w = Math.max(20, snap.startW - dx); h = Math.max(20, snap.startH + dy); break;
          case "ne": top = snap.startTop + dy; w = Math.max(20, snap.startW + dx); h = Math.max(20, snap.startH - dy); break;
          case "nw": left = snap.startLeft + dx; top = snap.startTop + dy; w = Math.max(20, snap.startW - dx); h = Math.max(20, snap.startH - dy); break;
        }
        updateObject(cur.targetId, { x: left, y: top, w, h });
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
    [doc, getCanvasPoint, updateObject, updateBackground]
  );

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    interactionRef.current = { mode: "idle" };
  }, []);

  useEffect(() => {
    setDoc({ ...initialDocument });
  }, [templateId]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)", height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)", flexWrap: "wrap" }}>
        <button type="button" className="btn small" onClick={() => setZoom((z) => Math.max(0.25, z - 0.1))}>−</button>
        <span style={{ minWidth: "4rem" }}>{Math.round(zoom * 100)}%</span>
        <button type="button" className="btn small" onClick={() => setZoom((z) => Math.min(2, z + 0.1))}>+</button>
        <label style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <input type="checkbox" checked={doc.background.locked} onChange={(e) => updateBackground({ locked: e.target.checked })} />
          Blocca sfondo
        </label>
        <button type="button" className="btn small" onClick={addRect}>Rettangolo</button>
        <button type="button" className="btn small" onClick={addEllipse}>Ellisse</button>
        <button type="button" className="btn small" onClick={addLabel}>Etichetta</button>
        {polygonDrawingPoints === null ? (
          <button type="button" className="btn small" onClick={startPolygon}>Poligono</button>
        ) : (
          <>
            <button type="button" className="btn primary small" onClick={finishPolygon} disabled={polygonDrawingPoints.length < 3}>
              Fine poligono ({polygonDrawingPoints.length} pt)
            </button>
            <button type="button" className="btn small" onClick={() => setPolygonDrawingPoints(null)}>Annulla</button>
          </>
        )}
        <button type="button" className="btn primary" onClick={handleSave} disabled={saving}>{saving ? "Salvataggio…" : "Salva"}</button>
        {saveError && <span style={{ color: "var(--error, #f87171)" }}>{saveError}</span>}
      </div>
      <div
        ref={viewportRef}
        style={{
          flex: 1,
          minHeight: 400,
          overflow: "hidden",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: "var(--r-m)",
          position: "relative",
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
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
                    <text x={0} y={14} fill="var(--text)" fontSize={o.fontSize ?? 14}>{o.text}</text>
                    {selectedId === o.id && <rect x={-2} y={-2} width={LABEL_HIT_W + 4} height={LABEL_HIT_H + 4} fill="none" stroke="var(--accent)" strokeWidth={2} />}
                  </g>
                );
              }
              if (o.type === "SHAPE") {
                if (o.kind === "POLYGON" && o.points && o.points.length >= 2) {
                  const d = o.points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ") + " Z";
                  return (
                    <g key={o.id}>
                      <path d={d} fill="rgba(212,175,55,0.2)" stroke="var(--accent)" strokeWidth={2} />
                      {selectedId === o.id && o.points.map((p, i) => (
                        <circle key={i} cx={p.x} cy={p.y} r={POLYGON_HANDLE_RADIUS_WORLD} fill="var(--accent)" />
                      ))}
                    </g>
                  );
                }
                const w = Math.max(20, o.w ?? 60), h = Math.max(20, o.h ?? 24);
                const isSelected = selectedId === o.id;
                if (o.kind === "ELLIPSE") {
                  return (
                    <g key={o.id} transform={`translate(${o.x + w/2}, ${o.y + h/2}) rotate(${o.rotation ?? 0}) translate(${-w/2}, ${-h/2})`}>
                      <ellipse cx={w/2} cy={h/2} rx={w/2} ry={h/2} fill="rgba(212,175,55,0.2)" stroke="var(--accent)" strokeWidth={2} />
                      {isSelected && [["nw",0,0],["ne",w,0],["sw",0,h],["se",w,h]].map(([handle, cx, cy]) => (
                        <circle key={String(handle)} cx={cx} cy={cy} r={HANDLE_WORLD} fill="var(--accent)" />
                      ))}
                    </g>
                  );
                }
                return (
                  <g key={o.id} transform={`translate(${o.x}, ${o.y}) rotate(${o.rotation ?? 0})`}>
                    <rect x={0} y={0} width={w} height={h} fill="rgba(212,175,55,0.2)" stroke="var(--accent)" strokeWidth={2} />
                    {isSelected && [["nw",0,0],["ne",w,0],["sw",0,h],["se",w,h]].map(([handle, hx, hy]) => (
                      <circle key={String(handle)} cx={hx} cy={hy} r={HANDLE_WORLD} fill="var(--accent)" />
                    ))}
                  </g>
                );
              }
              return null;
            })}
            {polygonDrawingPoints && polygonDrawingPoints.length > 0 && (
              <path
                d={polygonDrawingPoints.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ") + (polygonDrawingPoints.length > 2 ? " Z" : "")}
                fill="rgba(212,175,55,0.15)"
                stroke="var(--accent)"
                strokeWidth={2}
                strokeDasharray="4 4"
              />
            )}
          </g>
        </svg>
      </div>
    </div>
  );
}
