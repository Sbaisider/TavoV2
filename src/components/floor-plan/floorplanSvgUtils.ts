import type { ShapeStyle } from "@/lib/floorPlanDocument";

/** Polygon rows store `{ points, style? }`; RECT/ELLIPSE rows store `ShapeStyle` JSON only. */
export function parseObjectMeta(metaJson: string | null): {
  points?: { x: number; y: number }[];
  style?: ShapeStyle;
} {
  if (!metaJson?.trim()) return {};
  try {
    const v = JSON.parse(metaJson) as Record<string, unknown>;
    if (!v || typeof v !== "object") return {};
    if (Array.isArray(v.points)) {
      const points = v.points.filter(
        (p): p is { x: number; y: number } =>
          !!p &&
          typeof p === "object" &&
          typeof (p as { x: unknown }).x === "number" &&
          Number.isFinite((p as { x: number }).x) &&
          typeof (p as { y: unknown }).y === "number" &&
          Number.isFinite((p as { y: number }).y)
      );
      const st = v.style;
      return {
        points: points.length ? points : undefined,
        style: st && typeof st === "object" ? (st as ShapeStyle) : undefined,
      };
    }
    if ("stroke" in v || "fill" in v || "strokeWidth" in v || "fillOpacity" in v) {
      return { style: v as unknown as ShapeStyle };
    }
    return {};
  } catch {
    return {};
  }
}

export function parseLabelFontSize(metaJson: string | null): number {
  if (!metaJson?.trim()) return 14;
  try {
    const v = JSON.parse(metaJson) as { fontSize?: unknown };
    if (typeof v.fontSize === "number" && Number.isFinite(v.fontSize) && v.fontSize > 0) return v.fontSize;
  } catch {
    /* ignore */
  }
  return 14;
}

export function polygonPointsToPathD(points: { x: number; y: number }[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ") + " Z";
}
