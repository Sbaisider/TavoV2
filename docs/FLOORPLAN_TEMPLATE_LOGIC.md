# Floorplan Template Creation — Logic & Data Model

**Purpose:** Extract and document the floorplan template/editor logic (data model, key functions, behavior rules) for reuse in a rewrite. Read-only; no code changes.

**Scope:** Template creation/editor only. Excludes runtime "manage night" flows (e.g. piantina with payments, localStorage floorplan store). The "board" template/instance system uses `FloorPlanDocument` and `FloorPlanBoardEditor`.

---

## 1. File map

**Note:** The `/console` route has been removed. Paths below that referred to `src/app/console/` are obsolete; the platform admin area is now at `/app/admin` (`src/app/app/admin/`).

| Role | Path |
|------|------|
| **Document model & serialization** | `src/lib/floorPlanDocument.ts` |
| **Editor UI & interaction** | `src/components/floor-plan/FloorPlanBoardEditor.tsx` |
| **Template edit page** | *(obsolete — was under console)* |
| **Instance edit page** | *(obsolete — was under console)* |
| **Template API** | `src/app/api/admin/floor-plans/templates/[id]/route.ts` |
| **Service (create/update template, assign)** | `src/services/floorPlans.service.ts` |
| **Runtime piantina (different model)** | *(obsolete — was under console)* |

---

## 2. State model

### 2.1 FloorPlanDocument (template/instance content)

Defined in `src/lib/floorPlanDocument.ts`. This is the single source of truth for canvas content when editing a template or instance.

```ts
// Canvas size (logical pixels)
type CanvasSize = { w: number; h: number };

// Background image: position, size, opacity, lock. When locked, no drag/resize.
type DocumentBackground = {
  url: string | null;
  opacity: number;
  locked: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
};

// TABLE: used in instance mode (e.g. "manage night"); optional in template mode
type DocumentObjectTable = {
  id: string;
  type: "TABLE";
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number; 
  label: string;
  seats: number;
};

// Shape style (stroke/fill)
type ShapeStyle = {
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
  fillOpacity?: number;
};

// SHAPE: RECT, ELLIPSE (x,y,w,h,rotation) or POLYGON (points)
type DocumentObjectShape = {
  id: string;
  type: "SHAPE";
  kind: "RECT" | "POLYGON" | "ELLIPSE";
  x: number;
  y: number;
  w?: number;
  h?: number;
  rotation?: number;
  points?: { x: number; y: number }[];
  style?: ShapeStyle;
  name?: string;
};

// LABEL: text, optional fontSize and rotation
type DocumentObjectLabel = {
  id: string;
  type: "LABEL";
  x: number;
  y: number;
  text: string;
  fontSize?: number;
  rotation?: number;
};

type DocumentObject = DocumentObjectTable | DocumentObjectShape | DocumentObjectLabel;

type FloorPlanDocument = {
  version: number;
  canvas: { w: number; h: number };
  background: DocumentBackground;
  objects: DocumentObject[];
};
```

**Defaults (from `floorPlanDocument.ts`):**  
- `version: 1`  
- `canvas: { w: 1920, h: 1080 }`  
- `background: { url: null, opacity: 0.35, locked: true, x: 0, y: 0, w: 1920, h: 1080 }`  
- `objects: []`

### 2.2 Editor transform state (viewport)

In `FloorPlanBoardEditor.tsx`:

- **Pan:** `{ x: number, y: number }` — applied as `translate(pan.x, pan.y)` before scale. Not updated by pointer drag in current code.
- **Zoom:** number, range `0.25`–`2`. Applied as `scale(zoom)`. Updated by Ctrl+wheel and +/- buttons.
- **View transform:** `transform: translate(pan.x, pan.y) scale(zoom)` with `transformOrigin: "0 0"`.  
  So **screen** = **world · zoom + pan** ⇒ **world** = **(local − pan) / zoom** (where `local` is viewport-relative).

### 2.3 Editor interaction state

In `FloorPlanBoardEditor.tsx`, `InteractionState` holds:

- `active`, `pointerId`, `mode`, `targetId`
- For polygon: `vertexIndex`, `edgeIndex`
- For background resize: `backgroundCorner` (`"nw" | "ne" | "sw" | "se"`)
- `startWorld`, `startSnapshot`, `lastWorld`

Modes: `idle` | `pan` | `drag` | `resize` | `drawPolygon` | `movePolygon` | `moveVertex` | `moveEdge` | `dragBackground` | `resizeBackground`.

### 2.4 Persisted template metadata (API/DB)

Templates are stored with: `id`, `name`, `status`, `canvasW`, `canvasH`, `backgroundUrl`, `backgroundOpacity`, `documentJson` (stringified `FloorPlanDocument`), `createdAt`, `updatedAt`. The editable content is the parsed `document`; canvas size in the document should match `canvasW`/`canvasH` when loading/saving.

---

## 3. Function inventory

### 3.1 Document (src/lib/floorPlanDocument.ts)

| Function | Signature | Responsibility |
|----------|-----------|----------------|
| **createEmptyDocument** | `(canvasW?: number, canvasH?: number) => FloorPlanDocument` | Returns default document with given canvas size (default 1920×1080). |
| **parseDocumentJson** | `(json: string) => FloorPlanDocument` | Parses JSON; validates/normalizes `version`, `canvas`, `background`, `objects`. On parse error returns `createEmptyDocument()`. |
| **documentToJson** | `(doc: FloorPlanDocument) => string` | `JSON.stringify(doc)`. |
| **deepCopyDocumentWithNewIds** | `(doc: FloorPlanDocument) => FloorPlanDocument` | Deep copy; replaces every object `id` with `crypto.randomUUID()` to avoid collisions when copying template → instance. |
| **constrainPoint** | `(lastPoint: {x,y}, rawPoint: {x,y}, shiftHeld: boolean) => {x,y}` | If `shiftHeld`, snaps the segment from `lastPoint` to `rawPoint` to nearest of 0/45/90/135/180/225/270/315° while keeping distance. Used for polygon drawing. |
| **clampPolygonPoints** | `(points: {x,y}[], canvasW, canvasH) => {x,y}[]` | Translates polygon so its axis-aligned bounding box stays inside canvas with margin 24px. Preserves shape. |

### 3.2 Editor: coordinate mapping (FloorPlanBoardEditor.tsx)

| Function | Signature | Responsibility |
|----------|-----------|----------------|
| **getCanvasPoint** | `(e: React.PointerEvent \| React.MouseEvent \| { clientX, clientY }) => { x: number, y: number }` | Converts viewport-relative screen position to **world (canvas) coordinates**. Uses `viewportRef.getBoundingClientRect()`, then `(localX - pan.x) / zoom`, `(localY - pan.y) / zoom`. Guards against non-finite zoom/pan. |

**Invariant:** Screen position = `world * zoom + pan` (with origin top-left of viewport). So world = `(screen - pan) / zoom`.

### 3.3 Editor: hit-testing (FloorPlanBoardEditor.tsx)

| Function | Signature | Responsibility |
|----------|-----------|----------------|
| **pointInPolygon** | `(world: {x,y}, pts: {x,y}[]) => boolean` | Ray-casting point-in-polygon test. |
| **distanceToSegment** | `(p, a, b) => number` | Distance from point `p` to segment `a`–`b`. |
| **hitTestBackground** | `(world, background: {url, locked, x, y, w, h}, zoom) => { kind: "resizeBackground", corner } \| { kind: "dragBackground" } \| null` | If no `url` or `locked`, returns null. Else: corner handle hit if world within `8/zoom` of a corner (nw/ne/sw/se); else rect hit → dragBackground. |
| **hitTest** | `(world, objects, selectedId, isDrawingPolygon) => HitResult` | Iterates objects **reverse order** (topmost first). Returns first hit. For selected POLYGON: vertex (within POLYGON_HANDLE_RADIUS_WORLD 12) > edge (within POLYGON_EDGE_HIT_THRESHOLD_WORLD 10) > move polygon (point in polygon). For RECT/ELLIPSE: if selected, corner handle (within HANDLE_WORLD 15) > else rect hit → drag. TABLE/LABEL: axis-aligned rect hit → drag. LABEL hit box: 200×28. If nothing hit and `isDrawingPolygon` → `drawPolygon`; else `canvas`. |

**HitResult:** `vertex` | `edge` | `movePolygon` | `resize` | `drag` | `drawPolygon` | `canvas` | `resizeBackground` | `dragBackground`.

### 3.4 Editor: bounds / clamp (FloorPlanBoardEditor.tsx)

| Function | Signature | Responsibility |
|----------|-----------|----------------|
| **clamp** | `(obj: DocumentObject) => DocumentObject` | Keeps object inside canvas with `SAFE_MARGIN` (24). POLYGON: moves whole polygon so its AABB stays inside (canvas − margin); other objects: clamp `x,y` so the box `(x,y,w,h)` stays inside. Default w/h used when missing (e.g. 60×24 for labels). |

Used on every **updateObject** and when adding objects. No collision detection between objects; only canvas bounds.

### 3.5 Editor: object & background updates (FloorPlanBoardEditor.tsx)

| Function | Signature | Responsibility |
|----------|-----------|----------------|
| **updateObject** | `(id, patch: Partial<DocumentObject>) => void` | Replaces object by id with `clamp({ ...o, ...patch })`, then setState. |
| **updateBackground** | `(patch: Partial<DocumentBackground>) => void` | Merges patch into `doc.background` (url, opacity, locked, x, y, w, h); defaults canvas size from `doc.canvas` when w/h missing. |

### 3.6 Editor: pointer handlers (drag / resize / background)

All in `FloorPlanBoardEditor.tsx`; logic is inline in **handleOverlayPointerDown** and **handleOverlayPointerMove**.

- **Start drag:** On hit `drag`, store `startWorld` and snapshot `{ x, y }` of object. On move: `delta = world - startWorld`, set object to `snap.x + delta.x`, `snap.y + delta.y`, then **clamp** and apply via `scheduleUpdate({ doc })`.
- **Start resize (object):** On hit `resize` with handle (nw/ne/sw/se), store `startSnapshot: { handle, startLeft, startTop, startW, startH }`. On move: compute new left/top/w/h from handle and `deltaWorld`; min size 20×20; then **clamp** and apply.
- **Resize from handle:**  
  - `se`: `w = max(20, startW + dx)`, `h = max(20, startH + dy)`.  
  - `sw`: `left = startLeft + dx`, `w = max(20, startW - dx)`, `h = max(20, startH + dy)`.  
  - `ne`: `top = startTop + dy`, `w = max(20, startW + dx)`, `h = max(20, startH - dy)`.  
  - `nw`: `left = startLeft + dx`, `top = startTop + dy`, `w = max(20, startW - dx)`, `h = max(20, startH - dy)`.
- **Move polygon:** Snapshot = copy of `points`. On move: `newPoints = snapshot.map(p => ({ x: p.x + delta.x, y: p.y + delta.y }))`, then **clampPolygonPoints**(newPoints, canvasW, canvasH), apply.
- **Move vertex:** Snapshot = copy of points. On move: update only point at `vertexIndex` by delta, then **clampPolygonPoints**, apply.
- **Move edge:** Snapshot = copy of points. On move: move both endpoints of edge (indices `edgeIndex` and `(edgeIndex+1) % n`) by delta, then **clampPolygonPoints**, apply.
- **dragBackground:** Snapshot `{ x, y }`. On move: `background.x = snap.x + delta.x`, `background.y = snap.y + delta.y` (no size change).
- **resizeBackground:** Snapshot `{ x, y, w, h }`; corner determines which edge follows pointer. Min size 50×50. New x,y,w,h computed per corner (e.g. nw: x,y = world, w = startX+startW−x, h = startY+startH−y, then enforce minW/minH).

**End drag:** **handleOverlayPointerUp** / **handleOverlayPointerCancel** release pointer capture and reset `interactionRef` to `INIT_INTERACTION`.

### 3.7 Polygon drawing

- **Start:** `addPolygon()` sets `polygonDrawingPoints = []`, `selectedId = null`.
- **Add point:** On overlay pointer down with hit `drawPolygon`, append **constrainPoint**(lastPoint, world, shiftHeld) to points (or first raw point).
- **Finish:** Double-click or Enter with ≥3 points → **finishPolygon**(points): create POLYGON object with `clamp`, clear drawing state.
- **Cancel:** Escape or cancelPolygon() clears `polygonDrawingPoints`.

### 3.8 Rotate

- **Labels:** `rotateLabel90` adds 90° to `selectedLabel.rotation` (mod 360). No rotate for shapes/tables in the editor (rotation is stored but no handle in current UI).

---

## 4. Behavior rules

### 4.1 Lock (background)

- **Stored:** `background.locked: boolean` (default true).
- **When locked:** `hitTestBackground` returns null → no drag/resize handles; overlay does not start dragBackground/resizeBackground. Visual handles are not rendered when locked.
- **Toggle:** Checkbox in toolbar calls `updateBackground({ locked: e.target.checked })`.

### 4.2 Resize

- **Objects (RECT/ELLIPSE):** Only when object is **selected**. Handles at nw/ne/sw/se; handle size in world = 15. Min size 20×20 after resize; then **clamp** to canvas.
- **Background:** Only when **unlocked** and `url` set. Corners nw/ne/sw/se; hit radius `8/zoom` in world. Min size 50×50. No clamp to canvas (background can extend off canvas).

### 4.3 Bounds / forbidden zone

- **Canvas safe margin:** 24px (`SAFE_MARGIN`) from each edge. All objects (including polygons) are kept inside this area by **clamp** / **clampPolygonPoints**.
- **No forbidden zones** beyond the canvas rectangle; no collision between objects (overlap allowed).
- **Polygon:** Bounding box of points is translated so it stays inside (canvas − margin); relative positions of points unchanged.

### 4.4 Pan / zoom

- **Zoom:** 0.25–2. Ctrl+wheel: `setZoom(z => max(0.25, min(2, z - deltaY * 0.002)))`. Buttons: ±0.1.
- **Pan:** State exists; view is `translate(pan.x, pan.y) scale(zoom)`. Pan is **not** updated by pointer drag in the current implementation.
- **getCanvasPoint** uses current pan and zoom from refs so it stays correct during interactions.

### 4.5 Selection and topmost hit

- **Selection:** Single `selectedId`. Clicking an object selects it (and starts drag if pointer down on it); clicking canvas clears selection.
- **Hit order:** Objects array order = draw order; **hitTest** iterates from **last** to first, so topmost drawn object wins.

---

## 5. Constants (editor)

From `FloorPlanBoardEditor.tsx` and `floorPlanDocument.ts`:

| Name | Value | Use |
|------|--------|-----|
| SAFE_MARGIN | 24 | Canvas clamp margin (editor). |
| POLYGON_CLAMP_MARGIN | 24 | Polygon AABB margin (floorPlanDocument). |
| HANDLE_SIZE | 8 | Visual resize handle size (px). |
| POLYGON_HANDLE_RADIUS_WORLD | 12 | Polygon vertex hit radius (world). |
| POLYGON_EDGE_HIT_THRESHOLD_WORLD | 10 | Polygon edge hit distance (world). |
| HANDLE_WORLD | 15 | RECT/ELLIPSE corner hit radius (world). |
| Background corner hit radius | 8/zoom | World-space radius for background handles. |
| Default canvas | 1920×1080 | createEmptyDocument, parseDocumentJson fallback. |

---

## 6. Alternative model (runtime piantina)

The **piantina** "manage night" flow used a different model (formerly under `src/app/console/app/piantina/`; that route is removed). Key files were:

- **types.ts:** `Floorplan` (mapWidth, mapHeight, tables, obstacles), `Table` (x, y, width, height, payments), `Obstacle` (x, y, width, height).
- **floorplanStore.ts:** Reducer with clamp/collision helpers useful for a "no-overlap" layout:
  - **clampTablePosition** / **clampObstaclePosition:** Keep item inside `SAFE_MARGIN` (40) from map edges.
  - **collidesWithAny** / **obstacleCollidesWithAny:** AABB overlap with other tables/obstacles (excluding self).
  - **aabbOverlap:** Strict AABB overlap.
  - **UPDATE_TABLE** / **UPDATE_OBSTACLE:** After patch, clamp position; if still colliding with any other, revert (no update).

This is **not** the template editor; it's the runtime piantina with tables/obstacles and optional collision. Reuse these helpers if the rewrite needs collision detection or strict safe zones.

---

## 7. References (implementation locations)

- **State shape:** `src/lib/floorPlanDocument.ts` (lines 1–67, 69–75).
- **createEmptyDocument, parseDocumentJson, documentToJson, deepCopyDocumentWithNewIds:** `src/lib/floorPlanDocument.ts` (76–126).
- **constrainPoint, clampPolygonPoints:** `src/lib/floorPlanDocument.ts` (129–185).
- **getCanvasPoint:** `FloorPlanBoardEditor.tsx` ~202–220.
- **pointInPolygon, distanceToSegment:** `FloorPlanBoardEditor.tsx` ~76–98.
- **hitTestBackground:** `FloorPlanBoardEditor.tsx` ~100–121.
- **hitTest:** `FloorPlanBoardEditor.tsx` ~224–307.
- **clamp:** `FloorPlanBoardEditor.tsx` ~336–365.
- **updateObject, updateBackground:** `FloorPlanBoardEditor.tsx` ~367–388.
- **Pointer down/move/up:** `FloorPlanBoardEditor.tsx` ~384–614 (down), ~458–602 (move), ~604–624 (up/cancel).
- **Resize handle logic (object):** `FloorPlanBoardEditor.tsx` ~531–573.
- **Background resize/drag:** `FloorPlanBoardEditor.tsx` ~574–616.
- **Zoom (wheel, buttons):** `FloorPlanBoardEditor.tsx` ~378–381, ~769–776.

---

*Document generated from the Tavò codebase; no code changes.*
