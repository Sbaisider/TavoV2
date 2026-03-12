# Phase 1 Floorplan — Cleanup Pass Report (Pre–Phase 2)

## 1. What was changed

### RBAC
- **Confirmed** that club-side **admin** is a real Tavò membership role (`memberships.role` enum and `APPROVER_ROLES` in `src/lib/session.ts`). No removal.
- Added explicit comments in `src/app/api/floorplan-requests/route.ts` and `src/app/api/club/[clubSlug]/floorplan-requests/route.ts` that allowed roles (owner, admin, manager) are **club membership roles**, not platform admin. Platform admin remains `session.role === "admin"` (platform_admins table).

### Tenant-scoping
- **New primary club flow**: `GET /api/club/[clubSlug]/floorplan-requests` and `POST /api/club/[clubSlug]/floorplan-requests`. Tenant is resolved **server-side** from `clubSlug` (tenantsRepo.findBySlug), then membership/role is enforced. No `tenantId` in query or body.
- **SediClient** now uses these slug-based endpoints: fetches and submits with `clubSlug` only; request body is `{ locationId?, noteFromUser? }`.
- Legacy `GET/POST /api/floorplan-requests` (with `tenantId` in query/body) remain available; comments state they are secondary and that membership is strictly validated via `requireMembership` / `requireTenantRole`.

### source_template_id lineage
- **Schema**: Comment on `floorplans.source_template_id`: set when created by assignment; when a club **duplicates** a floorplan, the duplicate must have `source_template_id` cleared (fully independent copy).
- **Assignment service** (`src/services/floorplan-assignment.service.ts`): Documented lineage rule (assignment sets it; duplication must clear it) and read-only structural base (see below).

### Operational obstacles
- **New file** `src/lib/floorplan-types.ts`: Defines and documents structural vs operational object types. Introduces **OBSTACLE_RECT** as the explicit type for future club-side rectangular operational obstacles (no-placement / no-cross zones). TABLE and LABEL (operational) also listed. Structural types (LABEL, RECT, ELLIPSE, POLYGON) are template-only; operational types (TABLE, LABEL, OBSTACLE_RECT) are club configurator-only.
- **Schema**: Comment on `floorplan_objects.type` references `floorplan-types.ts`.
- **floorPlanDocument.ts**: Comment updated to mention OBSTACLE_RECT and floorplan-types.

### Template-derived structure read-only
- **Assignment service**: Comments state that objects copied from the template form the **read-only structural base**; club-side editing must not mutate or delete them; club configurator may only add operational objects (TABLE, LABEL, OBSTACLE_RECT).
- **Schema**: `floorplan_objects.type` comment describes structural (read-only for club) vs operational (club can add).
- **PHASE1_FLOORPLAN_REPORT.md**: Section 10 and 11 updated to state that template-derived structural objects are read-only and that club editing is limited to adding operational objects.

---

## 2. Club-side "admin": removed or confirmed?

**Confirmed as a real role.** The Tavò V2 schema defines `memberships.role` with enum including `"admin"`. `src/lib/session.ts` uses `APPROVER_ROLES = ["owner", "admin", "manager"]`. Platform admin is identified by `session.role === "admin"` in combination with platform_admins table / tenantId "system", not by the membership role. So club-side **admin** was not removed; it was explicitly documented as the membership role in code and in the report.

---

## 3. How tenant scoping works for floorplan requests now

- **Primary (club UI)**: Sedi page is under `/app/club/[clubSlug]/sedi`. Client calls `GET /api/club/${clubSlug}/floorplan-requests` and `POST /api/club/${clubSlug}/floorplan-requests` with body `{ locationId?, noteFromUser? }`. Server resolves tenant via `tenantsRepo.findBySlug(clubSlug)`, checks `tenant.type === "club"`, then `requireMembership(tenant.id, session)` (GET) or `requireTenantRole(tenant.id, session, ALLOWED_ROLES)` (POST). Tenant never comes from the client.
- **Secondary (legacy)**: `GET /api/floorplan-requests?tenantId=...` and `POST /api/floorplan-requests` with body `tenantId` still exist. Authorization is strict: `requireMembership(tenantId, ...)` / `requireTenantRole(tenantId, ...)` so the user must belong to that tenant. Comments mark these as secondary and document that validation is explicit.

---

## 4. Explicit rule for source_template_id after duplication

- **Assignment**: When a platform admin assigns a template to a club, the created floorplan row has **`source_template_id`** set to that template id.
- **Duplication**: When a club later **duplicates** a floorplan (to be implemented in Phase 2), the new floorplan row must be created with **`source_template_id` = null**. The duplicate is a fully independent copy; it must not behave as a template-derived linked artifact. No ongoing reference to the template; lineage is one-time at assignment only.
- This is documented in the schema comment on `source_template_id`, in `src/services/floorplan-assignment.service.ts`, and in `docs/PHASE1_FLOORPLAN_REPORT.md`.

---

## 5. How future operational obstacles are modeled/documented

- **Type name**: **OBSTACLE_RECT** — rectangular operational obstacle / column; club-defined no-placement zone for table configuration (not a generic decorative shape).
- **Where**: `src/lib/floorplan-types.ts` defines `OPERATIONAL_OBJECT_TYPES` (TABLE, LABEL, OBSTACLE_RECT), `STRUCTURAL_OBJECT_TYPES` (LABEL, RECT, ELLIPSE, POLYGON), and helpers `isStructuralObjectType` / `isOperationalObjectType`. File-level comment describes structural (template-only, read-only for club) vs operational (club configurator-only).
- **Schema**: No migration; `floorplan_objects.type` is already text. Comment on the column references `floorplan-types.ts` and the intended semantics.
- **Future club configurator**: Will be allowed to create/edit only operational types (TABLE, LABEL, OBSTACLE_RECT). Structural types remain read-only.

---

## 6. How the system makes template-derived structure read-only by design for future club editing

- **Data model**: Objects copied from the template at assignment time are stored in `floorplan_objects` with types LABEL, RECT, ELLIPSE, POLYGON. They are not tagged differently in the DB; the rule is **by type and origin**: structural types (and structural LABEL from template) are the “base” and must not be mutated by the club.
- **Documentation and code**:
  - `src/lib/floorplan-types.ts`: Structural vs operational types and the rule that club editing only adds operational objects.
  - `src/services/floorplan-assignment.service.ts`: States that copied objects form the read-only structural base and that the club configurator may only add operational objects (TABLE, LABEL, OBSTACLE_RECT).
  - Schema comment on `floorplan_objects.type`: Structural objects from template are read-only for club; operational objects are added by club.
  - Report (PHASE1 and this cleanup): Template-derived structural objects are read-only; club editing cannot alter canvas dimensions or that structural base.
- **Future implementation**: Club configurator UI and API will allow create/update/delete only for operational types (and only for objects not part of the template-derived set). Structural object types from the assignment copy will be excluded from edit/delete in the club editor. No schema change required for this rule; it is enforced in application logic and documented in the types and comments above.

---

*Cleanup pass complete. Phase 2 not started.*
