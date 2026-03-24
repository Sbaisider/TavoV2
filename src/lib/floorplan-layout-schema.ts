/**
 * Zod schema for admin floorplan layout JSON (Step 12A-12B).
 * Editorial source of truth only; no live/event runtime fields.
 */

import { z } from "zod";

const LAYOUT_OBJECT_TYPES = [
  "table",
  "bar",
  "dj_console",
  "dancefloor",
  "prive",
  "entrance",
  "wall",
  "text",
  "area_block",
] as const;

const TABLE_SHAPES = ["square", "rect", "round"] as const;

const metaSchema = z.object({
  name: z.string().min(1).max(200).optional().default(""),
  canvas: z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  }),
  background: z
    .object({
      type: z.enum(["color", "image"]),
      value: z.string(),
    })
    .optional()
    .default({ type: "color" as const, value: "#f6f1e8" }),
});

const zoneSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
});

const baseObjectSchema = z.object({
  id: z.string().min(1),
  type: z.enum(LAYOUT_OBJECT_TYPES),
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().positive().optional(),
  h: z.number().finite().positive().optional(),
  rotation: z.number().finite().optional().default(0),
  label: z.string().max(100).optional(),
});

const tableObjectSchema = baseObjectSchema.extend({
  type: z.literal("table"),
  shape: z.enum(TABLE_SHAPES),
  label: z.string().min(1).max(100),
  capacity: z.number().int().positive(),
  w: z.number().finite().positive(),
  h: z.number().finite().positive(),
  zoneId: z.string().min(1).optional(),
});
const barObjectSchema = baseObjectSchema.extend({ type: z.literal("bar") });
const djConsoleSchema = baseObjectSchema.extend({ type: z.literal("dj_console") });
const dancefloorSchema = baseObjectSchema.extend({ type: z.literal("dancefloor") });
const priveSchema = baseObjectSchema.extend({ type: z.literal("prive") });
const entranceSchema = baseObjectSchema.extend({ type: z.literal("entrance") });
const wallSchema = baseObjectSchema.extend({ type: z.literal("wall") });
const textSchema = baseObjectSchema.extend({ type: z.literal("text") });
const areaBlockSchema = baseObjectSchema.extend({ type: z.literal("area_block") });

const layoutObjectSchema = z.discriminatedUnion("type", [
  tableObjectSchema,
  barObjectSchema,
  djConsoleSchema,
  dancefloorSchema,
  priveSchema,
  entranceSchema,
  wallSchema,
  textSchema,
  areaBlockSchema,
]);

export const floorplanLayoutJsonSchema = z.object({
  meta: metaSchema,
  zones: z.array(zoneSchema),
  objects: z.array(layoutObjectSchema),
});

export type FloorplanLayoutJson = z.infer<typeof floorplanLayoutJsonSchema>;
export type FloorplanLayoutObject = z.infer<typeof layoutObjectSchema>;
export type FloorplanLayoutZone = z.infer<typeof zoneSchema>;

/**
 * Validate layout JSON and enforce:
 * - unique zone ids
 * - unique object ids
 * - unique table labels within the layout
 * - table zoneId references existing zone
 * - table objects have required w/h
 * - no negative coordinates for objects
 * - table objects not completely outside canvas bounds
 */
export function validateFloorplanLayoutJson(
  data: unknown
): { ok: true; data: FloorplanLayoutJson } | { ok: false; error: string; details?: unknown } {
  const parsed = floorplanLayoutJsonSchema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      error: "INVALID_FLOORPLAN_LAYOUT",
      details: parsed.error.flatten(),
    };
  }
  const layout = parsed.data;
  const zoneIds = new Set(layout.zones.map((z) => z.id));
  if (zoneIds.size !== layout.zones.length) {
    return { ok: false, error: "INVALID_FLOORPLAN_LAYOUT", details: "Duplicate zone id" };
  }

  const canvasW = layout.meta.canvas.width;
  const canvasH = layout.meta.canvas.height;
  const objectIds = new Set<string>();
  const tableLabels = new Set<string>();

  for (const obj of layout.objects) {
    if (objectIds.has(obj.id)) {
      return { ok: false, error: "INVALID_FLOORPLAN_LAYOUT", details: `Duplicate object id: ${obj.id}` };
    }
    objectIds.add(obj.id);

    if (obj.x < 0 || obj.y < 0) {
      return {
        ok: false,
        error: "INVALID_FLOORPLAN_LAYOUT",
        details: `Object ${obj.id} has negative coordinates`,
      };
    }

    if (obj.type === "table") {
      if (tableLabels.has(obj.label)) {
        return {
          ok: false,
          error: "INVALID_FLOORPLAN_LAYOUT",
          details: `Duplicate table label: ${obj.label}`,
        };
      }
      tableLabels.add(obj.label);

      if (obj.zoneId != null && !zoneIds.has(obj.zoneId)) {
        return {
          ok: false,
          error: "INVALID_FLOORPLAN_LAYOUT",
          details: `Table ${obj.id} references unknown zone: ${obj.zoneId}`,
        };
      }
      const w = obj.w ?? 80;
      const h = obj.h ?? 80;
      if (w <= 0 || h <= 0) {
        return {
          ok: false,
          error: "INVALID_FLOORPLAN_LAYOUT",
          details: `Table ${obj.id} has invalid size`,
        };
      }
      const right = obj.x + w;
      const bottom = obj.y + h;
      if (right <= 0 || bottom <= 0 || obj.x >= canvasW || obj.y >= canvasH) {
        return {
          ok: false,
          error: "INVALID_FLOORPLAN_LAYOUT",
          details: `Table ${obj.id} is completely outside canvas bounds`,
        };
      }
    }
  }

  return { ok: true, data: layout };
}

/** One row for the derived floorplan_layout_tables from a table object in the layout. */
export type ExtractedTableRow = {
  objectId: string;
  label: string;
  zoneId: string | null;
  zoneName: string | null;
  capacity: number;
  shape: string;
  baseX: number;
  baseY: number;
  width: number;
  height: number;
  rotation: number;
};

/**
 * Extract table objects from validated layout JSON for syncing to floorplan_layout_tables.
 */
export function extractTableObjectsFromLayout(layout: FloorplanLayoutJson): ExtractedTableRow[] {
  const zoneMap = new Map(layout.zones.map((z) => [z.id, z.name]));
  const rows: ExtractedTableRow[] = [];
  for (const obj of layout.objects) {
    if (obj.type !== "table") continue;
    rows.push({
      objectId: obj.id,
      label: obj.label,
      zoneId: obj.zoneId ?? null,
      zoneName: (obj.zoneId ? zoneMap.get(obj.zoneId) ?? null : null) as string | null,
      capacity: obj.capacity,
      shape: obj.shape,
      baseX: Math.round(obj.x),
      baseY: Math.round(obj.y),
      width: Math.round(obj.w),
      height: Math.round(obj.h),
      rotation: Math.round(obj.rotation ?? 0),
    });
  }
  return rows;
}

/** Empty layout stub for new drafts. */
export const EMPTY_LAYOUT_JSON: FloorplanLayoutJson = {
  meta: {
    name: "",
    canvas: { width: 1600, height: 900 },
    background: { type: "color", value: "#f6f1e8" },
  },
  zones: [],
  objects: [],
};

/** Create empty layout JSON with optional canvas size. */
export function createEmptyLayoutJson(
  width: number = 1600,
  height: number = 900,
  name: string = ""
): FloorplanLayoutJson {
  return {
    meta: {
      name,
      canvas: {
        width: Math.max(100, Math.min(10000, Math.round(width))),
        height: Math.max(100, Math.min(10000, Math.round(height))),
      },
      background: { type: "color", value: "#f6f1e8" },
    },
    zones: [],
    objects: [],
  };
}
