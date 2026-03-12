/**
 * Floorplan object type semantics (floorplan_objects.type and future club configurator).
 *
 * --- Structural (platform-admin template only; copied to club floorplan at assignment) ---
 * These types are created only in the platform-admin template editor.
 * When a template is assigned to a club, they are copied into floorplan_objects as the
 * read-only base structure. Club-side editing must NOT allow mutating or deleting these.
 *
 * - LABEL   — Text label (structural)
 * - RECT    — Rectangle shape (structural)
 * - ELLIPSE — Ellipse shape (structural)
 * - POLYGON — Polygon shape (structural)
 *
 * --- Operational (club-side configurator only; never in admin template) ---
 * These are added by owner/manager in the future club configurator. They are not
 * decorative; they define tables, labels, and no-placement zones for operations.
 *
 * - TABLE        — Reservable table (links to venue_tables).
 * - LABEL        — Operational label (club can add; distinct use from structural LABEL by context).
 * - OBSTACLE_RECT — Simple rectangular operational obstacle / column: no-cross, no-placement
 *                   area for club table configuration. Not a generic decorative shape.
 *
 * When implementing the club configurator:
 * - Allow creating/editing only TABLE, LABEL, OBSTACLE_RECT.
 * - Do not allow editing canvas dimensions or template-derived structural objects
 *   (objects with type RECT | ELLIPSE | POLYGON, or LABEL that came from template copy).
 */

export const STRUCTURAL_OBJECT_TYPES = ["LABEL", "RECT", "ELLIPSE", "POLYGON"] as const;
export type StructuralObjectType = (typeof STRUCTURAL_OBJECT_TYPES)[number];

/** Future club-side operational object types (no placement / table config). */
export const OPERATIONAL_OBJECT_TYPES = ["TABLE", "LABEL", "OBSTACLE_RECT"] as const;
export type OperationalObjectType = (typeof OPERATIONAL_OBJECT_TYPES)[number];

/** OBSTACLE_RECT: rectangular operational obstacle; club-defined no-placement zone. */
export const OBSTACLE_RECT_TYPE = "OBSTACLE_RECT" as const;

export function isStructuralObjectType(type: string): type is StructuralObjectType {
  return STRUCTURAL_OBJECT_TYPES.includes(type as StructuralObjectType);
}

export function isOperationalObjectType(type: string): type is OperationalObjectType {
  return OPERATIONAL_OBJECT_TYPES.includes(type as OperationalObjectType);
}
