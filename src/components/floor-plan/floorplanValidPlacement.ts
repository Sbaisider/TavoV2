/**
 * Aree valide per posizionamento tavoli extra sulla piantina: forme strutturali (oro / stanze),
 * esclusi ostacoli e label. Il centro del rettangolo tavolo deve restare dentro almeno una shape.
 */

import type { FloorplanObject } from "@/db/schema";
import { parseObjectMeta } from "./floorplanSvgUtils";

function pointInPolygon(x: number, y: number, points: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x;
    const yi = points[i].y;
    const xj = points[j].x;
    const yj = points[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 0.0000001) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Punto (user space) → coordinate locali oggetto prima della rotazione (come in SVG `translate` + `rotate`). */
function userToObjectLocal(userX: number, userY: number, o: FloorplanObject): { lx: number; ly: number } {
  const cx = o.width / 2;
  const cy = o.height / 2;
  const rad = (-o.rotation * Math.PI) / 180;
  const px = userX - o.x;
  const py = userY - o.y;
  const dx = px - cx;
  const dy = py - cy;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const lx = dx * cos - dy * sin + cx;
  const ly = dx * sin + dy * cos + cy;
  return { lx, ly };
}

function pointInRotatedRect(userX: number, userY: number, o: FloorplanObject): boolean {
  const { lx, ly } = userToObjectLocal(userX, userY, o);
  return lx >= 0 && lx <= o.width && ly >= 0 && ly <= o.height;
}

function pointInEllipseLocal(lx: number, ly: number, w: number, h: number): boolean {
  const rx = w / 2;
  const ry = h / 2;
  if (rx <= 0 || ry <= 0) return false;
  const dx = (lx - rx) / rx;
  const dy = (ly - ry) / ry;
  return dx * dx + dy * dy <= 1 + 1e-9;
}

/** True se (userX, userY) è dentro la geometria operativa dell'oggetto (area “stanza”). */
export function isPointInFloorplanValidObject(userX: number, userY: number, o: FloorplanObject): boolean {
  if (o.type === "LABEL" || o.type === "OBSTACLE_RECT") return false;

  if (o.type === "POLYGON") {
    const { points } = parseObjectMeta(o.metaJson);
    if (points && points.length >= 3) {
      return pointInPolygon(userX, userY, points);
    }
    return pointInRotatedRect(userX, userY, o);
  }

  if (o.type === "RECT") {
    return pointInRotatedRect(userX, userY, o);
  }

  if (o.type === "ELLIPSE") {
    const { lx, ly } = userToObjectLocal(userX, userY, o);
    return pointInEllipseLocal(lx, ly, o.width, o.height);
  }

  return false;
}

/** Aree strutturali “stanza” (fill oro in editor): POLYGON / RECT / ELLIPSE — non ostacoli, non label. */
export function listValidPlacementObjects(objects: FloorplanObject[]): FloorplanObject[] {
  return objects.filter((o) => o.type === "POLYGON" || o.type === "RECT" || o.type === "ELLIPSE");
}

export function isCenterInAnyValidRegion(
  centerX: number,
  centerY: number,
  validObjects: FloorplanObject[]
): boolean {
  for (const o of validObjects) {
    if (isPointInFloorplanValidObject(centerX, centerY, o)) return true;
  }
  return false;
}
