# Phase 1 — Floorplan Architecture Report

## 1. Schema / data model decisions

- **`floorplan_templates`** (new): Platform-level table, no `tenant_id`. Columns: `id`, `name`, `status` (draft | active), `canvas_w`, `canvas_h`, `document_json`, `created_at`, `updated_at`. Single source of truth for template content is **`document_json`** (full `FloorPlanDocument`: canvas, background, structural objects only).

- **`floorplan_requests`** (new): Club-initiated requests. Columns: `id`, `tenant_id`, `requested_by_user_id`, `location_id` (nullable), `note_from_user`, `status` (PENDING | APPROVED | REJECTED), `reviewed_at`, `reviewed_by_user_id`, `note_from_admin`, `assigned_template_id`, `created_floorplan_id`, `created_at`. Used for request/review/assignment flow.

- **`floorplans`** (existing, extended): Added **`source_template_id`** (nullable FK to `floorplan_templates`). When set, the floorplan is a derived copy from that template. Club floorplans remain tenant- and location-scoped; `source_template_id` is set only when created via assignment.

- **`floorplan_objects`** (unchanged): Remains the source of truth for **club** floorplan content (structural objects copied from template at assignment time, plus future TABLE/labels/obstacles added by the club). No dual source: templates use `document_json`; club floorplans use rows in `floorplan_objects`.

- **Locations**: Unchanged. Still created by club (owner/manager). Floorplan requests can reference an optional `location_id`; admin can supply a location when approving if the request had none.

---

## 2. Separate entities: admin templates vs club floorplans

Yes. We use **two distinct concepts**:

- **Admin templates**: Rows in **`floorplan_templates`**. No tenant; edited only by platform admins. Content in **`document_json`**. Allowed object types: LABEL, RECT, ELLIPSE, POLYGON (structure-only).

- **Club floorplans**: Rows in **`floorplans`** with `tenant_id` and `location_id`. Optionally **derived** from a template via `source_template_id`. Content stored in **`floorplan_objects`** (and later `venue_tables` for tables). At assignment time, template `document_json` is converted to `floorplan_objects` rows; from then on the club floorplan is independent (no live link to the template).

Reusing the same `floorplans` table for club floorplans (with an optional `source_template_id`) keeps the model clear and avoids a second "floorplan" table while keeping template and club-floorplan semantics explicit in code and API.

---

## 3. Files created / updated

**Created**

- `drizzle/0015_floorplan_templates_and_requests.sql` — migration
- `src/lib/floorPlanDocument.ts` — document model (structure-only)
- `src/services/floorplan-assignment.service.ts` — document → floorplan_objects conversion
- `src/repos/floorplan-templates.repo.ts`
- `src/repos/floorplan-requests.repo.ts`
- `src/app/api/admin/floorplan-templates/route.ts` — GET list, POST create
- `src/app/api/admin/floorplan-templates/[id]/route.ts` — GET one, PATCH metadata
- `src/app/api/admin/floorplan-templates/[id]/document/route.ts` — GET/PUT document
- `src/app/api/admin/floorplan-templates/[id]/assign/route.ts` — POST assign template to club
- `src/app/api/admin/floorplan-requests/route.ts` — GET list (admin)
- `src/app/api/admin/floorplan-requests/[id]/route.ts` — PATCH review (approve/reject, optional assign)
- `src/app/api/floorplan-requests/route.ts` — GET list by tenant, POST create (club)
- `src/components/floor-plan/FloorPlanTemplateEditor.tsx` — platform-admin template editor
- `src/app/app/admin/floorplan-templates/page.tsx` — list templates
- `src/app/app/admin/floorplan-templates/TemplatesListClient.tsx`
- `src/app/app/admin/floorplan-templates/new/page.tsx` — create template
- `src/app/app/admin/floorplan-templates/[id]/edit/page.tsx` — edit template (editor)
- `src/app/app/admin/floorplan-requests/page.tsx` — list requests
- `src/app/app/admin/floorplan-requests/FloorplanRequestsListClient.tsx` — list + review UI

**Updated**

- `src/db/schema.ts` — `floorplanTemplates`, `floorplanRequests`, `source_template_id` on `floorplans`, type exports
- `drizzle/meta/_journal.json` — entry for 0015
- `src/repos/floorplans.repo.ts` — `InsertFloorplan` includes `sourceTemplateId`
- `src/app/api/floorplans/route.ts` — pass `sourceTemplateId: null` when creating club floorplan
- `src/app/app/admin/AdminNav.tsx` — "Richieste piantina", "Template piantine", "Layout (legacy)"
- `src/app/app/admin/admin.module.css` — `.field`, `.fieldLabel`, `.fieldInput` for forms
- `src/app/app/club/[clubSlug]/sedi/SediClient.tsx` — "Richieste piantina" section: list requests, form to create request

---

## 4. Routes / pages added

- **Admin**
  - `GET /app/admin/floorplan-templates` — list templates
  - `GET /app/admin/floorplan-templates/new` — create template (form → redirect to edit)
  - `GET /app/admin/floorplan-templates/[id]/edit` — template editor
  - `GET /app/admin/floorplan-requests` — list floorplan requests, review (approve/reject, optional assign)

- **Club** (existing Sedi page)
  - Section "Richieste piantina": list requests, "Richiedi piantina" form (location optional, note)

---

## 5. APIs added or changed

**New**

- `GET/POST /api/admin/floorplan-templates` — list / create (platform admin)
- `GET/PATCH /api/admin/floorplan-templates/:id` — get / update metadata (platform admin)
- `GET/PUT /api/admin/floorplan-templates/:id/document` — get / save document JSON (platform admin)
- `POST /api/admin/floorplan-templates/:id/assign` — assign template to club (body: `tenantId`, `locationId`, optional `name`) → creates derived floorplan + copies structure to `floorplan_objects`
- `GET /api/admin/floorplan-requests` — list all requests (platform admin)
- `PATCH /api/admin/floorplan-requests/:id` — review: `status` (APPROVED | REJECTED), optional `noteFromAdmin`, optional `assignedTemplateId`, optional `locationId` (used when request had no location)
- `GET /api/floorplan-requests?tenantId=` — list requests for club (any member). **Secondary**: tenant from query; prefer slug-based route below.
- `POST /api/floorplan-requests` — create request (body: `tenantId`, optional `locationId`, optional `noteFromUser`). **Secondary**: tenant from body; must match membership.
- **Primary club flow** (slug-based, no client tenantId): `GET /api/club/[clubSlug]/floorplan-requests`, `POST /api/club/[clubSlug]/floorplan-requests` (body: optional `locationId`, optional `noteFromUser`). Tenant resolved server-side from clubSlug; membership enforced.

**Changed**

- `POST /api/floorplans` — create now sends `sourceTemplateId: null` for non-derived club floorplans (no change in behaviour, only type/schema alignment).

---

## 6. RBAC

- **Platform admin**: `session.role === "admin"` (platform_admins table; distinct from club role). All `/api/admin/floorplan-templates/*` and `/api/admin/floorplan-requests/*`.
- **Club roles** (memberships.role): **owner**, **admin**, **manager** are real Tavò membership roles (see schema and `src/lib/session.ts`). They are allowed to create floorplan requests and (later) manage club floorplans. "admin" here is the club-level role, not platform admin.
- **Club owner / admin / manager**: Create floorplan requests, list club requests. Cannot edit platform templates.
- **Club members (any)**: List requests for the club; no create.
- No new roles; existing Tavò role model only.

---

## 7. Request / accept–reject / assignment flow

1. **Club**: Owner/admin/manager goes to Sedi → "Richieste piantina" → "Richiedi piantina" → form (optional location, note) → POST **`/api/club/[clubSlug]/floorplan-requests`** (no tenantId in body; tenant from slug).
2. **Admin**: In "Richieste piantina" sees list → "Esamina" → chooses Approva/Rifiuta, optional note, optional "Assegna template" (and, if needed, location). On submit → PATCH `/api/admin/floorplan-requests/:id` with `status`, `noteFromAdmin`, optional `assignedTemplateId`, optional `locationId`.
3. **On APPROVED + assignedTemplateId**: Backend creates a **derived** floorplan (`floorplans` row with `source_template_id` set, same `tenant_id` and chosen `location_id`), then converts template `document_json` to structural objects and inserts them into `floorplan_objects` for that floorplan. Request is updated with `assigned_template_id`, `created_floorplan_id`, `reviewed_at`, `reviewed_by_user_id`. The club now has an owned copy of the structure; no ongoing link to the template document.
4. **On REJECTED**: Only `status`, `reviewed_at`, `reviewed_by_user_id`, optional `note_from_admin` are set.

---

## 8. Platform-admin template editor

- **Location**: `src/components/floor-plan/FloorPlanTemplateEditor.tsx`; used on `/app/admin/floorplan-templates/[id]/edit`.
- **Data**: Loads/saves via GET/PUT `/api/admin/floorplan-templates/:id/document`. Single source of truth for template content is `document_json` (no `floorplan_objects` for templates).
- **Behaviour** (aligned with `FLOORPLAN_TEMPLATE_LOGIC.md`):
  - Canvas size from `doc.canvas`; background image (url, opacity, locked, x, y, w, h).
  - Allowed types: **LABEL**, **RECT**, **ELLIPSE**, **POLYGON** (structure-only; no TABLE).
  - Pan/zoom (state; zoom 0.25–2, Ctrl+wheel and +/−).
  - World coordinates via `getCanvasPoint` (viewport → world).
  - Hit-test: background (drag/resize when unlocked), then objects reverse order; single selection.
  - Drag, resize (RECT/ELLIPSE corner handles), polygon move/vertex/edge; polygon drawing (add point, finish with "Fine poligono" when ≥3 points); clamp to canvas margin (SAFE_MARGIN 24).
  - Toolbar: zoom +/−, lock background, add Rettangolo/Ellisse/Etichetta, Poligono (and finish/cancel), Salva.
- **Persistence**: "Salva" PUTs the current document to the API; canvas dimensions are synced to template `canvas_w`/`canvas_h` on save.

---

## 9. Reuse / adaptation of `FLOORPLAN_TEMPLATE_LOGIC.md`

- **Document model**: Same semantics as `FloorPlanDocument` (version, canvas, background, objects). TABLE excluded; only LABEL and SHAPE (RECT, ELLIPSE, POLYGON) with the same fields (points, style, etc.).
- **Helpers**: `createEmptyDocument`, `parseDocumentJson`, `documentToJson`, `deepCopyDocumentWithNewIds`, `constrainPoint`, `clampPolygonPoints`, `clampObject` in `floorPlanDocument.ts` match or mirror the doc.
- **Editor**: Coordinate mapping, hit-test (background, then objects reverse, polygon vertex/edge/move), clamp/bounds, single selection, drag/resize/polygon drawing, background lock/opacity/drag/resize — all implemented to match the described behaviour. Pan state exists; zoom is wired (Ctrl+wheel, buttons). No TABLE handling; no collision between objects.
- **Deviation**: Editor is a single React component; no reuse of legacy `/console` or old `FloorPlanBoardEditor` paths. UX intent (structure-only, canvas, background, shapes, labels, polygon flow) is preserved.

---

## 10. Avoiding dual source of truth

- **Admin templates**: Content lives only in **`floorplan_templates.document_json`**. The editor reads/writes that via GET/PUT document API. No `floorplan_objects` rows for templates.
- **Club floorplans**: After assignment, content lives only in **`floorplan_objects`** (and later `venue_tables`). Assignment is a one-time copy from template into new rows. **Template-derived structural objects (LABEL, RECT, ELLIPSE, POLYGON from that copy) are the read-only base**: club-side editing must not mutate or delete them; club configurator may only add operational objects (TABLE, LABEL, OBSTACLE_RECT). See `src/lib/floorplan-types.ts` and assignment service comments.
- **Conversion**: `documentToFloorplanObjects()` maps document objects to rows (LABEL → type LABEL + label text; SHAPE RECT/ELLIPSE/POLYGON → type + x,y,w,h or points in meta_json). Used only at assignment time.

---

## 11. How this prepares for next steps

- **Club-side floorplan configuration**: Club floorplans exist in `floorplans` + `floorplan_objects`. Future club configurator: owner/manager may add only **operational** objects — TABLE, LABEL, **OBSTACLE_RECT** (rectangular no-placement zone). Structural objects (from template copy) are read-only. See `src/lib/floorplan-types.ts`.

- **Independent duplication**: Duplication must create a **fully independent copy**: copy `floorplans` row with new id and **`source_template_id` = null**, copy all `floorplan_objects` (new ids), copy `venue_tables` (new ids). No ongoing link to the template; the duplicate is not a template-derived artifact. See schema comment on `source_template_id` and `src/services/floorplan-assignment.service.ts`.

- **Event-time floorplan activation**: Events already have `location_id`. Later, an "active floorplans" relation (e.g. event ↔ floorplan or event ↔ location + floorplan) can be added so that for a given event the app shows only the activated floorplan(s) for that location/room. Current model does not block this: floorplans are per location and tenant; events are per tenant and location.

---

## Phase 1 cleanup (pre–Phase 2)

- **RBAC**: Club-side "admin" is a real Tavò membership role (schema, APPROVER_ROLES); not removed. Platform admin remains distinct (session.role === "admin" for platform_admins).
- **Tenant-scoping**: Primary club flow uses **slug-based** APIs: `GET/POST /api/club/[clubSlug]/floorplan-requests`. Tenant resolved server-side; no client-supplied tenantId. Legacy `?tenantId=` / body.tenantId routes kept with explicit membership checks.
- **source_template_id**: Assignment sets it; **duplication must set source_template_id = null** on the new copy (fully independent). Documented in schema and assignment service.
- **Operational obstacles**: **OBSTACLE_RECT** introduced in `src/lib/floorplan-types.ts` for future club no-placement rectangles; structural vs operational types documented.
- **Read-only structural base**: Template-derived objects (LABEL, RECT, ELLIPSE, POLYGON) in club floorplans are the read-only base; club editing must not mutate them. Documented in schema, assignment service, and report.

---

*Phase 1 deliverable — implementation report.*
