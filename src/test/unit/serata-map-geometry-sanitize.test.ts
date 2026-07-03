/**
 * Unit — server-side runtime map geometry sanitizer (argine contro coordinate corrotte sulla
 * mappa serata condivisa). Verifica clamp pivot, W/H entro i bound runtime, rotazione 0|90 e
 * la distinzione undefined (assente) vs null (clear).
 */

import { describe, it, expect } from "vitest";
import {
  sanitizeRuntimeMapGeometry,
  normalizeRuntimeMapRotation,
  RUNTIME_MAP_COORD_MAX,
} from "@/lib/serata-runtime-table-geometry";
import {
  RUNTIME_TABLE_MIN_W,
  RUNTIME_TABLE_MAX_W,
  RUNTIME_TABLE_MIN_H,
  RUNTIME_TABLE_MAX_H,
} from "@/lib/serata-runtime-table-dimensions";

describe("normalizeRuntimeMapRotation", () => {
  it("collassa qualunque angolo a 0 o 90", () => {
    expect(normalizeRuntimeMapRotation(0)).toBe(0);
    expect(normalizeRuntimeMapRotation(20)).toBe(0);
    expect(normalizeRuntimeMapRotation(44)).toBe(0);
    expect(normalizeRuntimeMapRotation(45)).toBe(90);
    expect(normalizeRuntimeMapRotation(90)).toBe(90);
    expect(normalizeRuntimeMapRotation(134)).toBe(90);
    expect(normalizeRuntimeMapRotation(180)).toBe(0);
    expect(normalizeRuntimeMapRotation(270)).toBe(90);
    expect(normalizeRuntimeMapRotation(360)).toBe(0);
    expect(normalizeRuntimeMapRotation(-90)).toBe(90);
  });
  it("null/undefined/NaN → 0", () => {
    expect(normalizeRuntimeMapRotation(null)).toBe(0);
    expect(normalizeRuntimeMapRotation(undefined)).toBe(0);
    expect(normalizeRuntimeMapRotation(Number.NaN)).toBe(0);
  });
});

describe("sanitizeRuntimeMapGeometry", () => {
  it("clamp coordinate negative a 0 e arrotonda", () => {
    const out = sanitizeRuntimeMapGeometry({ mapCanvasX: -50, mapCanvasY: -0.4 });
    expect(out.mapCanvasX).toBe(0);
    expect(out.mapCanvasY).toBe(0);
  });

  it("clamp coordinate enormi al bound assoluto", () => {
    const out = sanitizeRuntimeMapGeometry({ mapCanvasX: 9_999_999, mapCanvasY: 12345 });
    expect(out.mapCanvasX).toBe(RUNTIME_MAP_COORD_MAX);
    expect(out.mapCanvasY).toBe(12345);
  });

  it("clamp W/H degeneri o eccessivi entro i bound runtime", () => {
    const tiny = sanitizeRuntimeMapGeometry({ mapCanvasW: 1, mapCanvasH: 0 });
    expect(tiny.mapCanvasW).toBe(RUNTIME_TABLE_MIN_W);
    expect(tiny.mapCanvasH).toBe(RUNTIME_TABLE_MIN_H);

    const huge = sanitizeRuntimeMapGeometry({ mapCanvasW: 5000, mapCanvasH: 5000 });
    expect(huge.mapCanvasW).toBe(RUNTIME_TABLE_MAX_W);
    expect(huge.mapCanvasH).toBe(RUNTIME_TABLE_MAX_H);

    const negative = sanitizeRuntimeMapGeometry({ mapCanvasW: -10, mapCanvasH: -10 });
    expect(negative.mapCanvasW).toBe(RUNTIME_TABLE_MIN_W);
    expect(negative.mapCanvasH).toBe(RUNTIME_TABLE_MIN_H);
  });

  it("normalizza la rotazione arbitraria a 0|90", () => {
    expect(sanitizeRuntimeMapGeometry({ mapCanvasRotation: 250 }).mapCanvasRotation).toBe(90);
    expect(sanitizeRuntimeMapGeometry({ mapCanvasRotation: 215 }).mapCanvasRotation).toBe(0);
    expect(sanitizeRuntimeMapGeometry({ mapCanvasRotation: 13 }).mapCanvasRotation).toBe(0);
  });

  it("preserva undefined (campo assente) — non lo include nell'output", () => {
    const out = sanitizeRuntimeMapGeometry({ mapCanvasX: 100 });
    expect(out).toHaveProperty("mapCanvasX", 100);
    expect("mapCanvasY" in out).toBe(false);
    expect("mapCanvasW" in out).toBe(false);
    expect("mapCanvasH" in out).toBe(false);
    expect("mapCanvasRotation" in out).toBe(false);
  });

  it("preserva null esplicito (clear) per coordinate e dimensioni", () => {
    const out = sanitizeRuntimeMapGeometry({
      mapCanvasX: null,
      mapCanvasY: null,
      mapCanvasW: null,
      mapCanvasH: null,
    });
    expect(out.mapCanvasX).toBeNull();
    expect(out.mapCanvasY).toBeNull();
    expect(out.mapCanvasW).toBeNull();
    expect(out.mapCanvasH).toBeNull();
  });

  it("valori validi restano invariati", () => {
    const out = sanitizeRuntimeMapGeometry({
      mapCanvasX: 120,
      mapCanvasY: 240,
      mapCanvasW: 100,
      mapCanvasH: 60,
      mapCanvasRotation: 90,
    });
    expect(out).toEqual({
      mapCanvasX: 120,
      mapCanvasY: 240,
      mapCanvasW: 100,
      mapCanvasH: 60,
      mapCanvasRotation: 90,
    });
  });
});
