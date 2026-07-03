import {
  boundsRectRotateAroundCenter,
  type AxisBounds,
} from "@/components/floor-plan/floorplanContentBounds";
import {
  RUNTIME_TABLE_MIN_W,
  RUNTIME_TABLE_MAX_W,
  RUNTIME_TABLE_MIN_H,
  RUNTIME_TABLE_MAX_H,
} from "./serata-runtime-table-dimensions";

export type { AxisBounds };

/** Rotazione persistita sulla mappa runtime: solo 0° o 90° (orizzontale/verticale). */
export function normalizeRuntimeMapRotation(deg: number | null | undefined): 0 | 90 {
  if (deg == null || !Number.isFinite(deg)) return 0;
  const a = ((Math.round(deg) % 360) + 360) % 360;
  if (a >= 45 && a < 135) return 90;
  if (a >= 225 && a < 315) return 90;
  return 0;
}

/**
 * Bound assoluto di sicurezza sul pivot mappa runtime. La clamp fine al canvas/zone resta
 * lato client (serve canvas + zone + ostacoli per la UX); questo è solo l'argine server
 * contro coordinate assurde/negative che corromperebbero la mappa condivisa.
 */
export const RUNTIME_MAP_COORD_MAX = 20000;

export type RuntimeMapGeometryInput = {
  mapCanvasX?: number | null;
  mapCanvasY?: number | null;
  mapCanvasW?: number | null;
  mapCanvasH?: number | null;
  mapCanvasRotation?: number | null;
};

function clampMapCoord(v: number): number {
  return Math.min(RUNTIME_MAP_COORD_MAX, Math.max(0, Math.round(v)));
}

function sanitizeOptionalDim(
  v: number | null | undefined,
  min: number,
  max: number
): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || !Number.isFinite(v)) return null;
  return Math.min(max, Math.max(min, Math.round(v)));
}

function sanitizeOptionalCoord(v: number | null | undefined): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || !Number.isFinite(v)) return null;
  return clampMapCoord(v);
}

/**
 * Sanifica i campi geometria mappa runtime lato server (chokepoint route PATCH live-tables):
 * pivot X/Y clampati a [0, RUNTIME_MAP_COORD_MAX], W/H entro i bound runtime, rotazione 0|90.
 * Preserva `undefined` (campo assente → non toccare) vs `null` (clear esplicito).
 */
export function sanitizeRuntimeMapGeometry(input: RuntimeMapGeometryInput): RuntimeMapGeometryInput {
  const out: RuntimeMapGeometryInput = {};
  const x = sanitizeOptionalCoord(input.mapCanvasX);
  if (x !== undefined || input.mapCanvasX !== undefined) out.mapCanvasX = x ?? null;
  const y = sanitizeOptionalCoord(input.mapCanvasY);
  if (y !== undefined || input.mapCanvasY !== undefined) out.mapCanvasY = y ?? null;
  const w = sanitizeOptionalDim(input.mapCanvasW, RUNTIME_TABLE_MIN_W, RUNTIME_TABLE_MAX_W);
  if (w !== undefined || input.mapCanvasW !== undefined) out.mapCanvasW = w ?? null;
  const h = sanitizeOptionalDim(input.mapCanvasH, RUNTIME_TABLE_MIN_H, RUNTIME_TABLE_MAX_H);
  if (h !== undefined || input.mapCanvasH !== undefined) out.mapCanvasH = h ?? null;
  if (input.mapCanvasRotation !== undefined) {
    out.mapCanvasRotation = normalizeRuntimeMapRotation(input.mapCanvasRotation);
  }
  return out;
}

/** AABB del rettangolo w×h con top-left (px,py), rotazione attorno al centro (come rendering mappa live). */
export function runtimeTableCanvasAabb(
  px: number,
  py: number,
  w: number,
  h: number,
  rot: number
): AxisBounds {
  return boundsRectRotateAroundCenter(px, py, w, h, rot);
}

export function aabbIntersect2d(a: AxisBounds, b: AxisBounds): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

export type RuntimeTableObstacle = {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
};

export function hasRuntimeTableOverlap(
  selfKey: string,
  px: number,
  py: number,
  w: number,
  h: number,
  rot: number,
  obstacles: RuntimeTableObstacle[]
): boolean {
  const A = runtimeTableCanvasAabb(px, py, w, h, rot);
  for (const o of obstacles) {
    if (o.key === selfKey) continue;
    const B = runtimeTableCanvasAabb(o.x, o.y, o.w, o.h, o.rot);
    if (aabbIntersect2d(A, B)) return true;
  }
  return false;
}

/**
 * Mantiene il pivot dentro il documento [0,docW]×[0,docH] rispetto al bbox reale ruotato
 * (stessa convenzione SVG: translate(pivot) rotate(deg), rect 0,0,w,h).
 */
export function clampRuntimeTablePivotToCanvas(
  px: number,
  py: number,
  w: number,
  h: number,
  rot: number,
  docW: number,
  docH: number
): { x: number; y: number } {
  let x = px;
  let y = py;
  for (let i = 0; i < 20; i++) {
    const b = runtimeTableCanvasAabb(x, y, w, h, rot);
    let dx = 0;
    let dy = 0;
    if (b.minX < 0) dx += -b.minX;
    if (b.minY < 0) dy += -b.minY;
    if (b.maxX > docW) dx -= b.maxX - docW;
    if (b.maxY > docH) dy -= b.maxY - docH;
    if (dx === 0 && dy === 0) break;
    x += dx;
    y += dy;
  }
  return { x, y };
}

export function clampRuntimeTablePivotToZone(
  px: number,
  py: number,
  w: number,
  h: number,
  rot: number,
  zone: AxisBounds
): { x: number; y: number } {
  let x = px;
  let y = py;
  for (let i = 0; i < 20; i++) {
    const b = runtimeTableCanvasAabb(x, y, w, h, rot);
    let dx = 0;
    let dy = 0;
    if (b.minX < zone.minX) dx += zone.minX - b.minX;
    if (b.minY < zone.minY) dy += zone.minY - b.minY;
    if (b.maxX > zone.maxX) dx -= b.maxX - zone.maxX;
    if (b.maxY > zone.maxY) dy -= b.maxY - zone.maxY;
    if (dx === 0 && dy === 0) break;
    x += dx;
    y += dy;
  }
  return { x, y };
}

/** Come `clampRectToSerataZones`: sceglie la zona che minimizza lo spostamento del pivot. */
export function clampRuntimeTablePivotToSerataZones(
  px: number,
  py: number,
  w: number,
  h: number,
  rot: number,
  zones: AxisBounds[]
): { x: number; y: number } {
  if (zones.length === 0) return { x: px, y: py };
  let best = clampRuntimeTablePivotToZone(px, py, w, h, rot, zones[0]!);
  let bestD = (px - best.x) ** 2 + (py - best.y) ** 2;
  for (let i = 1; i < zones.length; i++) {
    const c = clampRuntimeTablePivotToZone(px, py, w, h, rot, zones[i]!);
    const d = (px - c.x) ** 2 + (py - c.y) ** 2;
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/**
 * Se la posizione target è in overlap, torna indietro lungo il segmento da (ox,oy) fino
 * all’ultima posizione libera (ricerca binaria). Se anche l’origine è in overlap, resta l’origine.
 */
export function resolveRuntimeDragWithoutOverlap(
  px: number,
  py: number,
  ox: number,
  oy: number,
  w: number,
  h: number,
  rot: number,
  selfKey: string,
  obstacles: RuntimeTableObstacle[]
): { x: number; y: number } {
  if (!hasRuntimeTableOverlap(selfKey, px, py, w, h, rot, obstacles)) {
    return { x: px, y: py };
  }
  if (!hasRuntimeTableOverlap(selfKey, ox, oy, w, h, rot, obstacles)) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      const tx = ox + (px - ox) * mid;
      const ty = oy + (py - oy) * mid;
      if (hasRuntimeTableOverlap(selfKey, tx, ty, w, h, rot, obstacles)) hi = mid;
      else lo = mid;
    }
    const t = lo;
    return { x: ox + (px - ox) * t, y: oy + (py - oy) * t };
  }
  return { x: ox, y: oy };
}

/** Se (px,py) è ancora in overlap dopo clamp, prova piccoli offset (seed / rotazione). */
export function nudgeRuntimeTablePivotOutOfOverlap(
  px: number,
  py: number,
  w: number,
  h: number,
  rot: number,
  selfKey: string,
  obstacles: RuntimeTableObstacle[],
  docW: number,
  docH: number,
  zones: AxisBounds[]
): { x: number; y: number } {
  if (!hasRuntimeTableOverlap(selfKey, px, py, w, h, rot, obstacles)) {
    return { x: px, y: py };
  }
  const deltas = [0, 10, -10, 20, -20, 30, -30, 40, -40];
  for (const dx of deltas) {
    for (const dy of deltas) {
      let x = px + dx;
      let y = py + dy;
      let c = clampRuntimeTablePivotToSerataZones(x, y, w, h, rot, zones);
      x = c.x;
      y = c.y;
      c = clampRuntimeTablePivotToCanvas(x, y, w, h, rot, docW, docH);
      x = c.x;
      y = c.y;
      if (!hasRuntimeTableOverlap(selfKey, x, y, w, h, rot, obstacles)) {
        return { x, y };
      }
    }
  }
  return { x: px, y: py };
}
