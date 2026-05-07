"use client";

import type { FloorplanObject } from "@/db/schema";
import { parseObjectMeta, parseLabelFontSize, polygonPointsToPathD } from "./floorplanSvgUtils";

/**
 * Strato strutturale (sola lettura): stessa geometria di {@link ClubFloorplanEditor} per POLYGON / ELLIPSE / RECT / LABEL
 * e fallback per TABLE / OBSTACLE_RECT / altro senza collegamento venue in vista live.
 */
export function StructuralFloorplanObjectSvg({ o }: { o: FloorplanObject }) {
  const strokeDefault = "var(--muted)";
  const sw = 1;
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
          d={polygonPointsToPathD(points)}
          fill={fill}
          fillOpacity={style?.fillOpacity}
          stroke={stroke}
          strokeWidth={strokeW}
        />
      );
    }
    return (
      <g transform={rot}>
        <rect
          x={0}
          y={0}
          width={o.width}
          height={o.height}
          fill={fill}
          fillOpacity={style?.fillOpacity}
          stroke={stroke}
          strokeWidth={strokeW}
          strokeDasharray="4 4"
        />
      </g>
    );
  }

  if (o.type === "ELLIPSE") {
    const { style } = parseObjectMeta(o.metaJson);
    const w = o.width;
    const h = o.height;
    return (
      <g transform={rot}>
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
      <g transform={rot}>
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
      <g transform={rot}>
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
    <g transform={rot}>
      <rect
        x={0}
        y={0}
        width={o.width}
        height={o.height}
        fill={fill}
        stroke={stroke}
        strokeWidth={sw}
        strokeDasharray={o.isLocked ? "4 4" : undefined}
      />
      {o.type === "TABLE" && (
        <text x={4} y={o.height / 2 + 4} fill="var(--text)" fontSize={12}>
          {o.label?.trim() ? o.label : "T"}
        </text>
      )}
    </g>
  );
}
