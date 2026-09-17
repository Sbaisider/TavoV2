/**
 * Floorplan document model for platform-admin global layouts and templates.
 * Structural: LABEL, RECT, ELLIPSE, POLYGON.
 * Operational for assignment: TABLE (stable `code` links to venue_tables after materialize + sync).
 * OBSTACLE_RECT stays club-side only in floorplan_objects; vocabolario storico ex src/lib/floorplan-types.ts (rimosso in TS-0.3).
 */

export const DEFAULT_CANVAS_W = 1920;
export const DEFAULT_CANVAS_H = 1080;
export const SAFE_MARGIN = 24;
export const POLYGON_CLAMP_MARGIN = 24;

export type CanvasSize = { w: number; h: number };

export type DocumentBackground = {
  url: string | null;
  opacity: number;
  locked: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type ShapeStyle = {
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
  fillOpacity?: number;
};

export type DocumentObjectShape = {
  id: string;
  type: "SHAPE";
  kind: "RECT" | "POLYGON" | "ELLIPSE";
  x: number;
  y: number;
  w?: number;
  h?: number;
  rotation?: number;
  points?: { x: number; y: number }[];
  style?: ShapeStyle;
  name?: string;
};

export type DocumentObjectLabel = {
  id: string;
  type: "LABEL";
  x: number;
  y: number;
  text: string;
  fontSize?: number;
  rotation?: number;
};

/** Table on the global layout: `code` is the operational key (venue_tables.code / sync). */
export type DocumentObjectTable = {
  id: string;
  type: "TABLE";
  x: number;
  y: number;
  /** Required non-empty after trim; must be unique per layout for stable venue binding. */
  code: string;
  w?: number;
  h?: number;
  rotation?: number;
  name?: string;
  capacity?: number;
  zone?: string;
};

export type DocumentObject = DocumentObjectShape | DocumentObjectLabel | DocumentObjectTable;

function normalizeRotation(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return value;
}

function isDocumentObjectTable(o: unknown): o is DocumentObjectTable {
  if (!o || typeof o !== "object") return false;
  const t = o as DocumentObjectTable;
  return (
    t.type === "TABLE" &&
    typeof t.id === "string" &&
    typeof t.x === "number" &&
    Number.isFinite(t.x) &&
    typeof t.y === "number" &&
    Number.isFinite(t.y) &&
    typeof t.code === "string" &&
    t.code.trim().length > 0
  );
}

export type FloorPlanDocument = {
  version: number;
  canvas: CanvasSize;
  background: DocumentBackground;
  objects: DocumentObject[];
};

const defaultBackground: DocumentBackground = {
  url: null,
  opacity: 0.35,
  locked: true,
  x: 0,
  y: 0,
  w: DEFAULT_CANVAS_W,
  h: DEFAULT_CANVAS_H,
};

export function createEmptyDocument(
  canvasW: number = DEFAULT_CANVAS_W,
  canvasH: number = DEFAULT_CANVAS_H
): FloorPlanDocument {
  return {
    version: 1,
    canvas: { w: canvasW, h: canvasH },
    background: {
      ...defaultBackground,
      w: canvasW,
      h: canvasH,
    },
    objects: [],
  };
}

export function parseDocumentJson(json: string): FloorPlanDocument {
  try {
    const parsed = JSON.parse(json) as FloorPlanDocument;
    if (!parsed || typeof parsed.version !== "number") return createEmptyDocument();
    const canvasW = typeof parsed.canvas?.w === "number" ? parsed.canvas.w : DEFAULT_CANVAS_W;
    const canvasH = typeof parsed.canvas?.h === "number" ? parsed.canvas.h : DEFAULT_CANVAS_H;
    const doc: FloorPlanDocument = {
      version: parsed.version,
      canvas: { w: canvasW, h: canvasH },
      background: {
        url: parsed.background?.url ?? null,
        opacity: typeof parsed.background?.opacity === "number" ? parsed.background.opacity : 0.35,
        locked: parsed.background?.locked !== false,
        x: typeof parsed.background?.x === "number" ? parsed.background.x : 0,
        y: typeof parsed.background?.y === "number" ? parsed.background.y : 0,
        w: typeof parsed.background?.w === "number" ? parsed.background.w : canvasW,
        h: typeof parsed.background?.h === "number" ? parsed.background.h : canvasH,
      },
      objects: Array.isArray(parsed.objects)
        ? parsed.objects
            .map((o): DocumentObject | null => {
              if (o == null || typeof o !== "object" || typeof (o as { id?: string }).id !== "string") {
                return null;
              }
              if ((o as DocumentObjectLabel).type === "LABEL") {
                const l = o as DocumentObjectLabel;
                if (typeof l.x !== "number" || typeof l.y !== "number") return null;
                return {
                  ...l,
                  rotation: normalizeRotation(l.rotation),
                };
              }
              if (isDocumentObjectTable(o)) {
                const t = o as DocumentObjectTable;
                return {
                  ...t,
                  rotation: normalizeRotation(t.rotation),
                };
              }
              if (
                (o as DocumentObjectShape).type === "SHAPE" &&
                ["RECT", "ELLIPSE", "POLYGON"].includes((o as DocumentObjectShape).kind)
              ) {
                const s = o as DocumentObjectShape;
                if (typeof s.x !== "number" || typeof s.y !== "number") return null;
                return {
                  ...s,
                  rotation: normalizeRotation(s.rotation),
                };
              }
              return null;
            })
            .filter((o): o is DocumentObject => o !== null)
        : [],
    };
    return doc;
  } catch {
    return createEmptyDocument();
  }
}

export function documentToJson(doc: FloorPlanDocument): string {
  return JSON.stringify(doc);
}

export function deepCopyDocumentWithNewIds(doc: FloorPlanDocument): FloorPlanDocument {
  return {
    ...doc,
    canvas: { ...doc.canvas },
    background: { ...doc.background },
    objects: doc.objects.map((o) => {
      if (o.type === "TABLE") {
        return { ...o, id: crypto.randomUUID() };
      }
      return {
        ...o,
        id: crypto.randomUUID(),
        ...(o.type === "SHAPE" && "points" in o && o.points
          ? { points: o.points.map((p) => ({ ...p })) }
          : {}),
      } as DocumentObject;
    }),
  };
}

/**
 * Constrain segment from lastPoint to rawPoint to nearest 0/45/90/... when shift held.
 */
export function constrainPoint(
  lastPoint: { x: number; y: number },
  rawPoint: { x: number; y: number },
  shiftHeld: boolean
): { x: number; y: number } {
  if (!shiftHeld) return { x: rawPoint.x, y: rawPoint.y };
  const dx = rawPoint.x - lastPoint.x;
  const dy = rawPoint.y - lastPoint.y;
  const dist = Math.sqrt(dx * dx + dy * dy) || 1;
  const angle = Math.atan2(dy, dx);
  const step = Math.PI / 4;
  const snapped = Math.round(angle / step) * step;
  return {
    x: lastPoint.x + dist * Math.cos(snapped),
    y: lastPoint.y + dist * Math.sin(snapped),
  };
}

/**
 * Translate polygon so its AABB stays inside canvas with margin.
 */
export function clampPolygonPoints(
  points: { x: number; y: number }[],
  canvasW: number,
  canvasH: number
): { x: number; y: number }[] {
  if (points.length === 0) return points;
  const margin = POLYGON_CLAMP_MARGIN;
  const minX = Math.min(...points.map((p) => p.x));
  const maxX = Math.max(...points.map((p) => p.x));
  const minY = Math.min(...points.map((p) => p.y));
  const maxY = Math.max(...points.map((p) => p.y));
  let dx = 0;
  let dy = 0;
  if (minX < margin) dx = margin - minX;
  else if (maxX > canvasW - margin) dx = canvasW - margin - maxX;
  if (minY < margin) dy = margin - minY;
  else if (maxY > canvasH - margin) dy = canvasH - margin - maxY;
  if (dx === 0 && dy === 0) return points;
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

/** Clamp object inside canvas with SAFE_MARGIN. Used by editor on update. */
export function clampObject(
  obj: DocumentObject,
  canvasW: number,
  canvasH: number
): DocumentObject {
  const m = SAFE_MARGIN;
  if (obj.type === "LABEL") {
    const w = 60;
    const h = 24;
    return {
      ...obj,
      x: Math.max(m, Math.min(canvasW - m - w, obj.x)),
      y: Math.max(m, Math.min(canvasH - m - h, obj.y)),
      rotation: normalizeRotation(obj.rotation),
    };
  }
  if (obj.type === "TABLE") {
    const w = Math.max(20, Math.round(obj.w ?? 60));
    const h = Math.max(20, Math.round(obj.h ?? 60));
    const rot = typeof obj.rotation === "number" && Number.isFinite(obj.rotation) ? obj.rotation : 0;
    return {
      ...obj,
      code: obj.code.trim(),
      x: Math.max(m, Math.min(canvasW - m - w, Math.round(obj.x))),
      y: Math.max(m, Math.min(canvasH - m - h, Math.round(obj.y))),
      w,
      h,
      rotation: rot,
    };
  }
  if (obj.type === "SHAPE") {
    if (obj.kind === "POLYGON" && obj.points?.length) {
      const clamped = clampPolygonPoints(obj.points, canvasW, canvasH);
      return { ...obj, points: clamped, rotation: normalizeRotation(obj.rotation) };
    }
    const w = Math.max(20, obj.w ?? 60);
    const h = Math.max(20, obj.h ?? 24);
    return {
      ...obj,
      x: Math.max(m, Math.min(canvasW - m - w, obj.x)),
      y: Math.max(m, Math.min(canvasH - m - h, obj.y)),
      w,
      h,
      rotation: normalizeRotation(obj.rotation),
    };
  }
  return obj;
}
