# Phase 2 — Club Floorplan Configurator

## 1. RBAC (owner / manager only)

- **Floorplan configurator** (list, edit, duplicate, request) is allowed only for club roles **owner** and **manager**. Role **admin** is excluded from this feature.
- **Platform admin** is unchanged: template creation, request review, template assignment.
- Implementation: `FLOORPLAN_CONFIG_ROLES = ["owner", "manager"]` in `src/lib/session.ts`. Used in:
  - `GET/POST /api/floorplan-requests`, `GET/POST /api/club/[clubSlug]/floorplan-requests`
  - `POST /api/floorplans`, `PATCH /api/floorplans/[id]`, `PUT /api/floorplans/[id]/objects`
  - `POST/PATCH /api/tables`, `POST /api/club/[clubSlug]/floorplans/[id]/duplicate`

## 2. Editability: `isLocked`

- **Schema**: `floorplan_objects.is_locked` (boolean). Default `false`.
- **Template-derived objects** (copied at assignment): `isLocked = true`. Visible in the club editor but **not** editable, movable, or deletable.
- **Club-added objects**: `isLocked = false`. Fully editable.
- **LABEL** can be both: structural (from template, locked) or operational (club-added, unlocked). Editability is determined by `isLocked`, not by type alone.
- Assignment service sets `isLocked: true` for every object when copying from template to `floorplan_objects`.
- PUT `/api/floorplans/:id/objects` **preserves** locked objects: server keeps existing locked rows and merges the body as the new set of unlocked objects.

## 3. TABLE and `venue_tables` (single source of truth)

- **`venue_tables`** is the operational source of truth for table data: code, name, capacity, zone, sort_order, is_active.
- **`floorplan_objects`** (type TABLE) holds the **position and size** on the canvas and is linked via `venue_tables.floorplan_object_id`.
- **Relationship**: One TABLE object on the canvas ↔ one `venue_tables` row. Position/size live in `floorplan_objects`; code/capacity/etc. live in `venue_tables`. No dual source: the editor updates position/size via the floorplan objects API and table data via the tables API.
- When the club adds a table in the editor: we create a `floorplan_object` (TABLE, `isLocked = false`) and then a `venue_tables` row with `floorplan_object_id` set to that object’s id. On save, the editor PUTs objects first, then POSTs/PATCHes tables as needed.

## 4. Club configurator features

- **List page** (`/app/club/[clubSlug]/piantine`): Lists floorplans with location name; “Apri editor” and “Duplica” for owner/manager.
- **Editor** (`/app/club/[clubSlug]/piantine/[floorplanId]`): Canvas with locked structural base (read-only) and editable operational objects (TABLE, LABEL, OBSTACLE_RECT). Add/move/resize/delete only for unlocked objects. Table code edited in sidebar; saved to `venue_tables`.
- **Duplicate** (`POST /api/club/[clubSlug]/floorplans/[id]/duplicate`): New floorplan with `source_template_id = null`; copies `floorplan_objects` (new ids, same `isLocked`) and `venue_tables` (new ids, new `floorplan_object_id` mapping).

## 5. OBSTACLE_RECT and LABEL

- **OBSTACLE_RECT**: Rectangular operational obstacle (columns, no-placement zones). Create, move, resize, delete when unlocked. Collision rules with tables can be added later.
- **LABEL**: Club-added labels are `isLocked = false`; template labels are `isLocked = true`. Behavior in the editor is driven by `isLocked`.

## 6. Files touched (Phase 2)

- **Schema**: `floorplan_objects.is_locked`; migration `0016_floorplan_objects_is_locked.sql`.
- **Session**: `FLOORPLAN_CONFIG_ROLES`.
- **APIs**: Floorplan-requests, floorplans, floorplans/objects, tables — use `FLOORPLAN_CONFIG_ROLES`; PUT objects merge semantics.
- **Assignment**: `documentToFloorplanObjects` and assign route set `isLocked: true` for template-derived objects.
- **Club APIs**: `GET /api/club/[clubSlug]/floorplans`, `POST .../floorplans/[id]/duplicate`.
- **UI**: Club nav “Piantine”; `PiantineListClient`; `ClubFloorplanEditor`; pages under `/app/club/[clubSlug]/piantine` and `.../piantine/[floorplanId]`.
