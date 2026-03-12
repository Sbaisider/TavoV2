/**
 * Converts a platform-admin template document into floorplan_objects rows.
 * Used when assigning a template to a club: create derived floorplan then copy structure.
 *
 * Source of truth: template = document_json; club floorplan = floorplan_objects.
 *
 * Lineage rule:
 * - Assignment sets floorplan.source_template_id. Objects copied here become the
 *   structural base of the club floorplan.
 * - When a club later duplicates a floorplan, the duplicate must be created with
 *   source_template_id = null (fully independent copy). No ongoing link to template.
 *
 * Read-only structural base:
 * - These objects (LABEL, RECT, ELLIPSE, POLYGON) are the template-derived structure.
 * - Club-side editing must NOT allow owner/manager to mutate or delete them.
 * - Club configurator may only add operational objects (TABLE, LABEL, OBSTACLE_RECT).
 */

import type { FloorPlanDocument, DocumentObject } from "@/lib/floorPlanDocument";

export type FloorplanObjectRow = {
  id: string;
  type: string;
  isLocked: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  label: string | null;
  metaJson: string | null;
};

/**
 * Convert document structural objects to floorplan_objects rows (new ids for independence).
 * These rows form the read-only structural base; club editing must not alter them.
 */
export function documentToFloorplanObjects(doc: FloorPlanDocument): FloorplanObjectRow[] {
  const now = new Date().toISOString();
  return doc.objects.map((obj) => documentObjectToRow(obj));
}

function documentObjectToRow(obj: DocumentObject): FloorplanObjectRow {
  const id = crypto.randomUUID();
  if (obj.type === "LABEL") {
    return {
      id,
      type: "LABEL",
      isLocked: true,
      x: obj.x,
      y: obj.y,
      width: 60,
      height: 24,
      rotation: obj.rotation ?? 0,
      label: obj.text ?? "",
      metaJson: JSON.stringify({ fontSize: obj.fontSize ?? 14 }),
    };
  }
  if (obj.type === "SHAPE") {
    if (obj.kind === "POLYGON" && obj.points && obj.points.length > 0) {
      const xs = obj.points.map((p) => p.x);
      const ys = obj.points.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const width = Math.max(...xs) - minX;
      const height = Math.max(...ys) - minY;
      return {
        id,
        type: "POLYGON",
        isLocked: true,
        x: minX,
        y: minY,
        width: Math.max(20, width),
        height: Math.max(20, height),
        rotation: 0,
        label: null,
        metaJson: JSON.stringify({ points: obj.points, style: obj.style }),
      };
    }
    const w = Math.max(20, obj.w ?? 60);
    const h = Math.max(20, obj.h ?? 24);
    return {
      id,
      type: obj.kind,
      isLocked: true,
      x: obj.x,
      y: obj.y,
      width: w,
      height: h,
      rotation: obj.rotation ?? 0,
      label: obj.name ?? null,
      metaJson: obj.style ? JSON.stringify(obj.style) : null,
    };
  }
  return {
    id,
    type: "RECT",
    isLocked: true,
    x: 0,
    y: 0,
    width: 20,
    height: 20,
    rotation: 0,
    label: null,
    metaJson: null,
  };
}
