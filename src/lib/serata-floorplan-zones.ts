import type { FloorplanObject } from "@/db/schema";
import {
  boundsForStructuralFloorplanObject,
  isLikelyFullDocumentBleed,
  type AxisBounds,
} from "@/components/floor-plan/floorplanContentBounds";

export type { AxisBounds };

/**
 * Aree candidate per posizionare tavoli runtime (RECT non full-bleed, POLYGON, ELLIPSE).
 * Esclude LABEL; TABLE collegati alla sede vanno esclusi dal layer strutturale prima della chiamata.
 */
export function listSerataPlacementZones(
  objects: FloorplanObject[],
  docWidth: number,
  docHeight: number
): AxisBounds[] {
  const out: AxisBounds[] = [];
  for (const o of objects) {
    if (o.type === "LABEL") continue;
    const b = boundsForStructuralFloorplanObject(o);
    if (o.type === "RECT" && isLikelyFullDocumentBleed(b, docWidth, docHeight)) continue;
    out.push(b);
  }
  if (out.length === 0) {
    const pad = 24;
    return [
      {
        minX: pad,
        minY: pad,
        maxX: Math.max(docWidth - pad, pad + 1),
        maxY: Math.max(docHeight - pad, pad + 1),
      },
    ];
  }
  return out;
}

export function clampRectTopLeftToBounds(
  x: number,
  y: number,
  w: number,
  h: number,
  bounds: AxisBounds
): { x: number; y: number } {
  const maxX = Math.max(bounds.minX, bounds.maxX - w);
  const maxY = Math.max(bounds.minY, bounds.maxY - h);
  const nx = Math.min(Math.max(x, bounds.minX), maxX);
  const ny = Math.min(Math.max(y, bounds.minY), maxY);
  return { x: nx, y: ny };
}

/** Sceglie la zona che minimizza lo spostamento rispetto alla posizione desiderata. */
export function clampRectToSerataZones(
  x: number,
  y: number,
  w: number,
  h: number,
  zones: AxisBounds[]
): { x: number; y: number } {
  if (zones.length === 0) return { x, y };
  let best = clampRectTopLeftToBounds(x, y, w, h, zones[0]!);
  let bestD = (x - best.x) ** 2 + (y - best.y) ** 2;
  for (let i = 1; i < zones.length; i++) {
    const c = clampRectTopLeftToBounds(x, y, w, h, zones[i]!);
    const d = (x - c.x) ** 2 + (y - c.y) ** 2;
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

export function pickInitialPositionInZones(
  zones: AxisBounds[],
  index: number,
  w: number,
  h: number
): { x: number; y: number } {
  const z = zones[0]!;
  const col = index % 6;
  const row = Math.floor(index / 6);
  const gap = 8;
  let x = z.minX + gap + col * (w + gap);
  let y = z.minY + gap + row * (h + gap);
  return clampRectTopLeftToBounds(x, y, w, h, z);
}
