import type { FloorplanObject } from "@/db/schema";
import { parseObjectMeta } from "./floorplanSvgUtils";

/** Geometria overlay mappa serata (da `event_table_live` o equivalente). */
export type CanvasMapPlacementFields = {
  mapCanvasX: number | null;
  mapCanvasY: number | null;
  mapCanvasW: number | null;
  mapCanvasH: number | null;
  mapCanvasRotation: number | null;
};

/**
 * Bounding box assi-allineato in coordinate utente del floorplan (stesso sistema di `x`/`y` sui `floorplan_objects`).
 * Usato per derivare il `viewBox` senza assumere dimensioni fisse di documento.
 */

export type AxisBounds = { minX: number; minY: number; maxX: number; maxY: number };

function isValidBounds(b: AxisBounds): boolean {
  return (
    Number.isFinite(b.minX) &&
    Number.isFinite(b.minY) &&
    Number.isFinite(b.maxX) &&
    Number.isFinite(b.maxY) &&
    b.minX <= b.maxX &&
    b.minY <= b.maxY
  );
}

const EMPTY: AxisBounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

function union(a: AxisBounds, b: AxisBounds): AxisBounds {
  if (!isValidBounds(b)) return a;
  if (!isValidBounds(a)) return b;
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

/** Come `translate(x,y) rotate(deg)` sui tavoli/extra in LiveFloorplanView: rotazione attorno all’origine locale (angolo in alto a sinistra). */
export function boundsRectRotateAroundOrigin(
  x: number,
  y: number,
  w: number,
  h: number,
  deg: number
): AxisBounds {
  if (w <= 0 || h <= 0) {
    return { minX: x, minY: y, maxX: x + Math.max(w, 1), maxY: y + Math.max(h, 1) };
  }
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const corners = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ].map((p) => ({
    x: x + p.x * c - p.y * s,
    y: y + p.x * s + p.y * c,
  }));
  let minX = corners[0]!.x;
  let maxX = corners[0]!.x;
  let minY = corners[0]!.y;
  let maxY = corners[0]!.y;
  for (const p of corners) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

/** Come StructuralFloorplanObjectSvg: `translate(x,y) rotate(deg, cx, cy)` con centro nel bbox. */
export function boundsRectRotateAroundCenter(
  x: number,
  y: number,
  w: number,
  h: number,
  deg: number
): AxisBounds {
  if (w <= 0 || h <= 0) {
    return { minX: x, minY: y, maxX: x + Math.max(w, 1), maxY: y + Math.max(h, 1) };
  }
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const corners = [
    { x: x, y: y },
    { x: x + w, y: y },
    { x: x + w, y: y + h },
    { x: x, y: y + h },
  ].map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    return {
      x: cx + dx * c - dy * s,
      y: cy + dx * s + dy * c,
    };
  });
  let minX = corners[0]!.x;
  let maxX = corners[0]!.x;
  let minY = corners[0]!.y;
  let maxY = corners[0]!.y;
  for (const p of corners) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

function boundsPolygonPoints(points: { x: number; y: number }[]): AxisBounds {
  let minX = points[0]!.x;
  let maxX = points[0]!.x;
  let minY = points[0]!.y;
  let maxY = points[0]!.y;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

/** Allineato a StructuralFloorplanObjectSvg (POLYGON path assoluto vs fallback; resto con rotazione al centro). */
export function boundsForStructuralFloorplanObject(o: FloorplanObject): AxisBounds {
  if (o.type === "POLYGON") {
    const { points } = parseObjectMeta(o.metaJson);
    if (points && points.length >= 3) {
      return boundsPolygonPoints(points);
    }
    return boundsRectRotateAroundCenter(o.x, o.y, o.width, o.height, o.rotation);
  }
  return boundsRectRotateAroundCenter(o.x, o.y, o.width, o.height, o.rotation);
}

export type LiveFloorplanViewBox = { minX: number; minY: number; width: number; height: number };

/**
 * Rettangoli strutturali che coprono quasi tutto il documento (sfondi, griglie) gonfiano l’unione
 * fino a ~docWidth×docHeight: il viewBox coincide col documento e il “ritaglio” non cambia nulla visivamente.
 * Si esclude solo `type === "RECT"` con bbox quasi full-bleed; i POLYGON restano (sagome sala, rientranze).
 */
export function isLikelyFullDocumentBleed(b: AxisBounds, docWidth: number, docHeight: number): boolean {
  if (docWidth <= 0 || docHeight <= 0) return false;
  const bw = b.maxX - b.minX;
  const bh = b.maxY - b.minY;
  if (bw < 2 || bh < 2) return false;
  const rw = bw / docWidth;
  const rh = bh / docHeight;
  const areaRatio = (bw * bh) / (docWidth * docHeight);
  return rw >= 0.85 && rh >= 0.85 && areaRatio >= 0.72;
}

export type LiveFloorplanViewBoxDiagnostics = {
  docWidth: number;
  docHeight: number;
  counts: {
    otherObjects: number;
    tableObjects: number;
    extrasOnMap: number;
    structuralSkippedFullBleed: number;
  };
  usedFallback: boolean;
  /** Oggetti strutturali esclusi perché classificati come full-bleed (tipico sfondo). */
  skippedFullBleedObjectIds: string[];
  /** Bounding box prima del padding (null se fallback). */
  accBeforePad: AxisBounds | null;
  /** Rapporto area(viewBox) / area(documento). Vicino a 1 = crop inefficace (caso tipico prima dell’esclusione bleed). */
  viewBoxAreaRatioOfDocument: number;
};

/**
 * Unisce l’area utile di struttura, tavoli collegati (trasform live) ed extra su mappa.
 * Padding in unità utente del floorplan (indipendente dalla dimensione nominale del documento).
 */
export function computeLiveFloorplanViewBoxWithDiagnostics(params: {
  docWidth: number;
  docHeight: number;
  otherObjects: FloorplanObject[];
  tableObjects: FloorplanObject[];
  extrasOnMap: CanvasMapPlacementFields[];
  /**
   * Estensione sotto il rect del tavolo in coordinate locali (come `o.height` aggiuntivo sotto),
   * es. overlay runtime prenotazioni. Solo valori ≥ 0.
   */
  tableLocalOverflowBelow?: (o: FloorplanObject) => number;
  /** Tavoli sede runtime serata (`event_table_live` map_canvas_*), non oggetti floorplan. */
  runtimeVenueRects?: { x: number; y: number; width: number; height: number; rotation?: number }[];
}): { viewBox: LiveFloorplanViewBox; diagnostics: LiveFloorplanViewBoxDiagnostics } {
  const {
    docWidth,
    docHeight,
    otherObjects,
    tableObjects,
    extrasOnMap,
    tableLocalOverflowBelow,
    runtimeVenueRects = [],
  } = params;

  let acc: AxisBounds = EMPTY;
  const skippedFullBleedObjectIds: string[] = [];

  for (const o of otherObjects) {
    const b = boundsForStructuralFloorplanObject(o);
    if (o.type === "RECT" && isLikelyFullDocumentBleed(b, docWidth, docHeight)) {
      skippedFullBleedObjectIds.push(o.id);
      continue;
    }
    acc = union(acc, b);
  }
  for (const o of tableObjects) {
    const extraBelow = Math.max(0, Math.round(tableLocalOverflowBelow?.(o) ?? 0));
    acc = union(
      acc,
      boundsRectRotateAroundOrigin(o.x, o.y, o.width, o.height + extraBelow, o.rotation)
    );
  }
  for (const et of extrasOnMap) {
    const px = et.mapCanvasX ?? 0;
    const py = et.mapCanvasY ?? 0;
    const w = et.mapCanvasW ?? 0;
    const h = et.mapCanvasH ?? 0;
    const rot = et.mapCanvasRotation ?? 0;
    acc = union(acc, boundsRectRotateAroundOrigin(px, py, w, h, rot));
  }
  for (const r of runtimeVenueRects) {
    const rot = r.rotation ?? 0;
    acc = union(acc, boundsRectRotateAroundCenter(r.x, r.y, r.width, r.height, rot));
  }

  const usedFallback = !isValidBounds(acc);
  let viewBox: LiveFloorplanViewBox;
  let accBeforePad: AxisBounds | null = null;

  if (usedFallback) {
    viewBox = { minX: 0, minY: 0, width: docWidth, height: docHeight };
  } else {
    accBeforePad = { ...acc };
    const bw = acc.maxX - acc.minX;
    const bh = acc.maxY - acc.minY;
    const pad = Math.max(24, Math.min(40, Math.round(0.02 * Math.max(bw, bh, 1))));
    viewBox = {
      minX: acc.minX - pad,
      minY: acc.minY - pad,
      width: bw + 2 * pad,
      height: bh + 2 * pad,
    };
  }

  const docArea = docWidth * docHeight;
  const viewBoxAreaRatioOfDocument =
    docArea > 0 ? (viewBox.width * viewBox.height) / docArea : 1;

  return {
    viewBox,
    diagnostics: {
      docWidth,
      docHeight,
      counts: {
        otherObjects: otherObjects.length,
        tableObjects: tableObjects.length,
        extrasOnMap: extrasOnMap.length,
        structuralSkippedFullBleed: skippedFullBleedObjectIds.length,
      },
      usedFallback,
      skippedFullBleedObjectIds,
      accBeforePad,
      viewBoxAreaRatioOfDocument,
    },
  };
}

/** @deprecated Preferire {@link computeLiveFloorplanViewBoxWithDiagnostics} per log/diagnostica. */
export function computeLiveFloorplanViewBox(params: {
  docWidth: number;
  docHeight: number;
  otherObjects: FloorplanObject[];
  tableObjects: FloorplanObject[];
  extrasOnMap: CanvasMapPlacementFields[];
}): LiveFloorplanViewBox {
  return computeLiveFloorplanViewBoxWithDiagnostics(params).viewBox;
}
