> **DOCUMENTO SUPERATO (TS-0.4, 17/09/2026).** Archiviato in `docs/legacy/club/` come
> riferimento storico del solo verticale Club. La fonte di verità su architettura,
> sequenza di lavoro e decisioni è `docs/TAVO_SYSTEM_ROADMAP.md`; le decisioni superate
> sono elencate in `docs/adr/ADR-001-tavo-system.md`. Il contenuto sottostante è
> congelato e non va aggiornato.

# Step 7 — Active Event Context (Tables / Reservations) — Full Technical Review Report

This document is a **reporting and analysis only** review of the Step 7 implementation. No code or roadmap has been modified.

---

## 1. Active Event Resolver

### Where the resolver lives

- **File:** `src/lib/active-event.ts`
- **Repo primitive used:** `src/repos/events.repo.ts` — `findOpenByTenantId(tenantId)`

### Function names and behaviour

| Function | Purpose | Return type |
|----------|---------|-------------|
| `getActiveEventForTenant(tenantId)` | Returns the current open event for the tenant, or `null` if none exists. | `Promise<Event \| null>` |
| `requireActiveEventForTenant(tenantId)` | Same resolution; if no open event, returns a structured domain failure instead of null. | `Promise<RequireActiveEventSuccess \| RequireActiveEventFailure>` |

### Logic to find the active event

- The **active event** is defined as the single event with `status = 'open'` for the tenant.
- The one-open-per-tenant invariant is enforced elsewhere (event lifecycle: `event.service.ts` and DB partial unique index); the resolver only **reads**.
- **Implementation:** Both functions call `eventsRepo.findOpenByTenantId(tenantId)`.
- **`findOpenByTenantId`** (in `events.repo.ts`): single query — `events.findFirst({ where: and(eq(events.tenantId, tenantId), eq(events.status, "open")) })`. Returns full `Event` row or `null`.
- **`requireActiveEventForTenant`** then maps the result: if event exists → `{ ok: true, event }`; otherwise → `{ ok: false, code: "NO_ACTIVE_EVENT", message: "..." }`.

### Reusable primitive

- Yes. The reusable primitive is the **`active-event` module** (`src/lib/active-event.ts`). It is the single place that exposes “get/require active event for tenant” for live modules.

### Which modules use it

- **`src/services/reservations.service.ts`** — uses `requireActiveEventForTenant(tenantId)` when listing or creating reservations without an explicit `eventId`.
- **`src/app/app/club/[clubSlug]/tavoli/page.tsx`** — uses `getActiveEventForTenant(tenant.id)` in the server component to decide whether to show the live Tavoli UI or the “no active event” fallback.

No other modules call `getActiveEventForTenant` or `requireActiveEventForTenant`.

### Duplicate “find open event” logic

- **No duplicate logic** for “get the one open event for tenant” in the codebase.
- **`events.repo.ts`** also has:
  - `countOpenByTenantId(tenantId)` — count of open events (used for invariant checks).
  - `findOneOpenEventIdExcluding(tenantId, excludeEventId)` — used by **event transition** to detect another open event when opening a new one.
- Those serve **event lifecycle** (transition validation), not “resolve active event for live modules.” The only function used to **return the active event** for live modules is `findOpenByTenantId`, and it is only invoked via `active-event.ts`.

**Conclusion:** A single reusable primitive exists; no duplicate “get active event for tenant” queries elsewhere.

---

## 2. Event Context Resolution Strategy

### Pattern chosen: **Pattern B**

- **Endpoints accept an optional `eventId`.**
  - If **absent:** backend resolves the **active event** (and fails with `NO_ACTIVE_EVENT` if none).
  - If **present:** backend **validates** that the event exists and belongs to the tenant, then uses it.

### Where the logic lives

- **Service layer:** `src/services/reservations.service.ts`
  - **`listReservations(tenantId, eventId?)`:** if `eventId` is provided → `eventsRepo.getById(eventId)` and check `event.tenantId === tenantId`; else → `requireActiveEventForTenant(tenantId)`.
  - **`createReservation(tenantId, payload)`:** if `payload.eventId` is provided → same event fetch + tenant check; else → `requireActiveEventForTenant(tenantId)`. Then validates `venueTableId` via `venueTablesRepo.getByIdAndTenantId(..., tenantId)`.
- **Route layer:** `src/app/api/club/[clubSlug]/reservations/route.ts`
  - **GET:** reads `eventId` from query (`request.nextUrl.searchParams.get("eventId")`), passes `tenant.id` and `eventId` to `reservationsService.listReservations(tenant.id, eventId)`.
  - **POST:** parses body, passes `tenant.id` and payload (including optional `eventId`) to `reservationsService.createReservation(tenant.id, payload)`.
  - Routes do **not** implement resolution or validation; they only pass through to the service and map service results to HTTP status and envelope.

So: **event context resolution and validation are entirely in the service layer**; routes are thin and delegate to the service.

---

## 3. Database Model

### New table: `table_reservations`

#### Full schema definition (Drizzle)

```ts
// src/db/schema.ts (excerpt)
export const tableReservations = sqliteTable("table_reservations", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  eventId: text("event_id").notNull().references(() => events.id),
  venueTableId: text("venue_table_id").notNull().references(() => venueTables.id),
  guestName: text("guest_name"),
  pax: integer("pax").notNull().default(0),
  status: text("status", {
    enum: ["RESERVED", "SEATED", "CANCELLED"],
  }).notNull().default("RESERVED"),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
```

#### Migration SQL (`drizzle/0017_table_reservations.sql`)

```sql
CREATE TABLE "table_reservations" (
  "id" text PRIMARY KEY NOT NULL,
  "tenant_id" text NOT NULL REFERENCES "tenants"("id"),
  "event_id" text NOT NULL REFERENCES "events"("id"),
  "venue_table_id" text NOT NULL REFERENCES "venue_tables"("id"),
  "guest_name" text,
  "pax" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'RESERVED' NOT NULL,
  "notes" text,
  "created_at" text NOT NULL,
  "updated_at" text NOT NULL
);
```

#### Indexes

- **None** defined in schema or migration. Only the primary key on `id` is present. Queries are by `eventId` (list) or `id` (get); there is no dedicated index on `event_id` or `tenant_id`.

#### Foreign keys

- `tenant_id` → `tenants(id)`
- `event_id` → `events(id)`
- `venue_table_id` → `venue_tables(id)`

#### Constraints

- Primary key on `id`.
- NOT NULL on: `id`, `tenant_id`, `event_id`, `venue_table_id`, `pax`, `status`, `created_at`, `updated_at`.
- Defaults: `pax = 0`, `status = 'RESERVED'`.
- No UNIQUE constraints. No CHECK constraints in SQL (Drizzle enum for `status` is application-level in SQLite).

### How relationships are enforced

| Relationship | Database | Service |
|--------------|----------|---------|
| **reservation → tenant** | FK `tenant_id` → `tenants(id)`. Insert always uses tenant from route (slug → tenant). | Route resolves tenant from `clubSlug`; service receives `tenantId` and passes it into `create()`. No cross-tenant insert possible. |
| **reservation → event** | FK `event_id` → `events(id)`. | Event is either from `requireActiveEventForTenant(tenantId)` (same tenant) or from `getById(eventId)` with explicit check `event.tenantId === tenantId`. Invalid or other-tenant event → `EVENT_NOT_FOUND`, no insert. |
| **reservation → venue table** | FK `venue_table_id` → `venue_tables(id)`. | `venueTablesRepo.getByIdAndTenantId(venueTableId, tenantId)` ensures the table belongs to the same tenant. If not found → `VENUE_TABLE_NOT_FOUND`, no insert. |

### Tenant consistency

- **Database:** FK guarantees that `tenant_id`, `event_id`, and `venue_table_id` reference existing rows; it does **not** guarantee that `event.tenantId` or `venue_tables.tenantId` equals `table_reservations.tenant_id`.
- **Service:** Ensures tenant consistency before insert:
  - Event (explicit or active) is validated to belong to `tenantId`.
  - Venue table is validated with `getByIdAndTenantId(..., tenantId)`.
  - Insert uses the same `tenantId` for the reservation row.

So: **tenant consistency is enforced by service validation**; the DB enforces referential integrity but not cross-table tenant equality.

---

## 4. API Routes

### Routes involved in table reservations

| File | Method | Purpose |
|------|--------|---------|
| `src/app/api/club/[clubSlug]/reservations/route.ts` | GET | List table reservations for the club. Optional `eventId` query; if missing, uses active event (409 if none). |
| `src/app/api/club/[clubSlug]/reservations/route.ts` | POST | Create a table reservation. Body: `venueTableId` (required), `guestName`, `pax`, `notes`, `eventId` (optional). If no `eventId`, uses active event (409 if none). |

No other API routes were added or changed for Step 7 reservations.

### How tenant identity is obtained

- **Always from the URL:** `clubSlug` from the dynamic segment `[clubSlug]`.
- **Lookup:** `tenantsRepo.findBySlug(clubSlug)` → `tenant.id` is the tenant identity used for the rest of the handler.
- **No client-supplied tenantId** is used for authorization or scoping; session is used only for auth and RBAC (membership/role), not for choosing tenant.

### How `eventId` is validated

- **GET:** `eventId` is optional query param. Passed to `reservationsService.listReservations(tenant.id, eventId)`. Inside the service: if `eventId` is present, `eventsRepo.getById(eventId)` and then `event.tenantId !== tenantId` → return `EVENT_NOT_FOUND`; otherwise list by that event.
- **POST:** `eventId` is optional in body. Same service: if present, event is loaded and checked for `event.tenantId === tenantId`; otherwise active event is required. So **eventId is always validated for tenant ownership** in the service before any list or create.

### How `venueTableId` is validated

- **POST only.** After resolving event (explicit or active), the service calls `venueTablesRepo.getByIdAndTenantId(payload.venueTableId, tenantId)`. If null → `VENUE_TABLE_NOT_FOUND`. So **venueTableId is validated to belong to the same tenant** before create.

---

## 5. Service Layer

### Service files related to table reservations

| File | Responsibilities | Functions exposed |
|------|------------------|-------------------|
| `src/services/reservations.service.ts` | Event-aware list and create for table reservations. Resolves active event when `eventId` is absent; validates event and venue table ownership. | `listReservations(tenantId, eventId?)`, `createReservation(tenantId, payload)`. Re-exports `NO_ACTIVE_EVENT_CODE`. |

### Where event validation occurs

- **In `listReservations`:** If `eventId` is provided, `eventsRepo.getById(eventId)` then `event.tenantId !== tenantId` → `EVENT_NOT_FOUND`. If no `eventId`, `requireActiveEventForTenant(tenantId)` (which fails if no open event).
- **In `createReservation`:** Same: explicit `eventId` → get event and check `event.tenantId === tenantId`; else → `requireActiveEventForTenant(tenantId)`.

### Where tenant validation occurs

- **Tenant identity** is fixed by the route (slug → tenant); the service receives `tenantId` and does not look it up.
- **Event ownership:** `event.tenantId === tenantId` in both list and create when using explicit `eventId`.
- **Venue table ownership:** `venueTablesRepo.getByIdAndTenantId(venueTableId, tenantId)` in create; no create if the table is not in the same tenant.

### Use of active-event resolver

- **Yes.** `reservations.service.ts` imports `active-event` and calls `requireActiveEventForTenant(tenantId)` when listing or creating without an explicit `eventId`.

---

## 6. Repository Layer

### Repositories used for reservation queries

| File | Main queries | Tenant filtering |
|------|--------------|------------------|
| `src/repos/table-reservations.repo.ts` | `listByEventId(eventId)`, `getById(id)`, `getByIdAndTenantId(id, tenantId)`, `create(data)` | `listByEventId` filters by `eventId` only (event is already tenant-scoped by service). `getByIdAndTenantId` filters by `id` and `tenantId`. `create` receives full row including `tenantId` from service. |
| `src/repos/events.repo.ts` | `findOpenByTenantId(tenantId)`, `getById(id)` | `findOpenByTenantId`: `tenantId` + `status = 'open'`. `getById`: by id only; tenant check is in service. |
| `src/repos/venue-tables.repo.ts` | `getByIdAndTenantId(id, tenantId)`, `listByTenantId(tenantId)` | Both filter by `tenantId` (and id where applicable). |
| `src/repos/tenants.repo.ts` | Used by route: `findBySlug(clubSlug)` to get tenant. | N/A for reservations data. |

### Cross-tenant reads/writes

- **Reads:** `listByEventId(eventId)` returns all reservations for that event. The **service** only calls it with an `eventId` that has already been validated to belong to the tenant (either from explicit check or from active event). So effectively no cross-tenant list. `getById` / `getByIdAndTenantId` are tenant-safe when used with a tenant-scoped id (e.g. after create, or for future update/delete).
- **Writes:** `create(data)` inserts a row with `tenantId` supplied by the service. The service only ever passes the tenant resolved from the route (slug). Event and venue table are validated to that same tenant before insert. So **no cross-tenant writes** from this flow.
- **Guarantee:** Cross-tenant safety is achieved by **service-layer validation** (event and venue table ownership) and by **route-layer tenant resolution** (slug → tenant only). The repo does not accept arbitrary `eventId` or `tenantId` from the client; they are always derived server-side.

---

## 7. RBAC Enforcement

### Who can list reservations

- **Any club member** with access to the club (i.e. membership in that tenant). The GET handler uses `requireMembership(tenant.id, auth.session)` and does **not** require a specific role. So list is allowed for all roles that can access the club (owner, admin, manager, staff, etc.).

### Who can create reservations

- **Owner and manager only.** The POST handler uses `requireTenantRole(tenant.id, auth.session, FLOORPLAN_CONFIG_ROLES)`. Creation is forbidden for other roles (e.g. staff, customer).

### Where RBAC checks occur

- **Route layer only:** in `src/app/api/club/[clubSlug]/reservations/route.ts`. GET uses `requireMembership`; POST uses `requireTenantRole(..., FLOORPLAN_CONFIG_ROLES)`. The service layer does not perform RBAC; it assumes the route has already enforced it.

### Role constant used

- **`FLOORPLAN_CONFIG_ROLES`** from `src/lib/session.ts`, defined as `["owner", "manager"]`.
- This is the **same** constant used for floorplan configuration (owner/manager only; admin excluded for that feature). Step 7 reuses it for “who can create table reservations” so that the same roles that configure floorplans/tables can also create reservations. No new role group was introduced.

---

## 8. UI Integration

### Tavoli main page (`/app/club/[clubSlug]/tavoli`)

- **Server component** (`tavoli/page.tsx`): Resolves tenant from slug, requires membership, then calls `getActiveEventForTenant(tenant.id)`.
  - **If no active event:** Renders `TavoliClient` with `noActiveEvent={true}`, `eventId={null}`, empty reservations and tables. No API call for list (so no 409 on page load).
  - **If active event exists:** Fetches `listReservations(tenant.id, activeEvent.id)` and `venueTablesRepo.listByTenantId(tenant.id)` on the server, then passes `noActiveEvent={false}`, `eventId={activeEvent.id}`, reservations, tables, and `canManage` (from FLOORPLAN_CONFIG_ROLES) to `TavoliClient`.
- **Client** (`TavoliClient.tsx`):
  - **When `noActiveEvent` is true:** Renders a card with message “Non c'è alcuna serata aperta…” and a “Vai a Serate” link to `/app/club/[clubSlug]/serate`. No list, no form.
  - **When `noActiveEvent` is false:** Renders the reservations list and (if `canManage` and tables exist) the “Nuova prenotazione” form. On submit, POSTs to `/api/club/[clubSlug]/reservations` with `eventId` set to the active event id (so backend could also resolve it; sending it keeps the contract explicit).

### Event detail Tavoli section (`/app/club/[clubSlug]/serate/[eventId]`)

- **Server component** (event detail page): Loads event (and validates tenant). Then calls `listReservations(tenant.id, event.id)` and `venueTablesRepo.listByTenantId(tenant.id)`, and passes reservations, tables, and `canManageTavoli` (FLOORPLAN_CONFIG_ROLES) to `EventTavoliSection` together with `eventId={event.id}`.
- **Client** (`EventTavoliSection.tsx`): Renders “Tavoli e prenotazioni” for **that** event: list of reservations and create form. Every create POST includes `eventId` in the body so the backend uses that explicit event (historical/context view). No active-event resolution is needed on this page.

### Handling of contexts

- **Active event present:** Tavoli main page shows the active event name and the list/form; data is loaded server-side for that event.
- **No active event:** Tavoli main page shows the fallback message and “Vai a Serate”; no list or form, no 409 from the UI (resolution is done in the server component).
- **Explicit event context:** Event detail page always has an `eventId` from the route; the Tavoli section uses that event for both display and create; no dependency on “active” event.

---

## 9. Error Handling

| Case | Handler | HTTP status | Example response |
|------|---------|-------------|------------------|
| **No active event** (list or create without eventId when no open event) | Service returns `{ ok: false, code: "NO_ACTIVE_EVENT", message }`. Route maps to 409. | 409 Conflict | `{ "ok": false, "error": { "code": "NO_ACTIVE_EVENT", "message": "Nessun evento aperto per questo club. Apri una serata da Serate per operare sui tavoli." }, "requestId": "..." }` |
| **Invalid eventId** (non-existent or wrong tenant) | Service returns `EVENT_NOT_FOUND`. Route maps to 404. | 404 Not Found | `{ "ok": false, "error": { "code": "EVENT_NOT_FOUND", "message": "Evento non trovato" }, "requestId": "..." }` |
| **Event from another tenant** | Treated as “event not found”: same service check (`event.tenantId !== tenantId`), same 404 and `EVENT_NOT_FOUND` (no information leak). | 404 Not Found | Same as above. |
| **Invalid venueTableId** (non-existent or other tenant) | Service returns `VENUE_TABLE_NOT_FOUND`. Route maps to 400. | 400 Bad Request | `{ "ok": false, "error": { "code": "VENUE_TABLE_NOT_FOUND", "message": "Tavolo non trovato o non appartiene a questo club" }, "requestId": "..." }` |

All responses use the standard envelope `{ ok, data | error, requestId }`. The `error` object is structured as `{ code, message }` (and optionally `details`).

---

## 10. File Changes Summary

| Full path | Created / Modified | Purpose |
|-----------|--------------------|---------|
| `src/lib/active-event.ts` | Created | Reusable active-event resolver: `getActiveEventForTenant`, `requireActiveEventForTenant`. |
| `src/repos/events.repo.ts` | Modified | Added `findOpenByTenantId(tenantId)` returning full Event or null. |
| `src/db/schema.ts` | Modified | Added `tableReservations` table and `TableReservation` / `NewTableReservation` types. |
| `drizzle/0017_table_reservations.sql` | Created | Migration creating `table_reservations` table. |
| `drizzle/meta/_journal.json` | Modified | Registered migration `0017_table_reservations`. |
| `src/repos/table-reservations.repo.ts` | Created | CRUD for table_reservations: listByEventId, getById, getByIdAndTenantId, create. |
| `src/services/reservations.service.ts` | Created | Event-aware list and create; uses active-event and validates event/venue table. |
| `src/app/api/club/[clubSlug]/reservations/route.ts` | Created | GET (list) and POST (create) reservations; tenant from slug; delegates to service. |
| `src/app/app/club/ClubNav.tsx` | Modified | Added “Tavoli” nav item linking to `/app/club/[clubSlug]/tavoli`. |
| `src/app/app/club/[clubSlug]/tavoli/page.tsx` | Created | Server page: resolve active event, load reservations/tables or show fallback. |
| `src/app/app/club/[clubSlug]/tavoli/TavoliClient.tsx` | Created | Client: no-active-event fallback or list + create form for live context. |
| `src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx` | Modified | Fetches reservations and tables for event; passes to EventTavoliSection; canManageTavoli. |
| `src/app/app/club/[clubSlug]/serate/[eventId]/EventTavoliSection.tsx` | Created | Event-detail section: list reservations for event + create form (explicit eventId). |
| `src/app/app/club/[clubSlug]/serate/[eventId]/EventDetailClient.tsx` | Modified | Placeholder text updated: “Liste PR, Staff e Note” (Tavoli no longer “coming later”). |

---

## 11. Full Contents of Modified Files

### 11.1 `src/lib/active-event.ts` (created)

```ts
/**
 * Active event resolver: reusable backend primitive for live modules.
 * Resolves the tenant's current open event (status = 'open').
 * One-open-per-tenant invariant is enforced by event lifecycle; this module only reads.
 */

import * as eventsRepo from "@/repos/events.repo";
import type { Event } from "@/db/schema";

/** Domain error when no active event exists (for requireActiveEventForTenant). */
export const NO_ACTIVE_EVENT_CODE = "NO_ACTIVE_EVENT" as const;

export type RequireActiveEventSuccess = { ok: true; event: Event };
export type RequireActiveEventFailure = {
  ok: false;
  code: typeof NO_ACTIVE_EVENT_CODE;
  message: string;
};

/**
 * Get the current open event for the tenant.
 * Returns null if none exists (no open event).
 */
export async function getActiveEventForTenant(tenantId: string): Promise<Event | null> {
  return eventsRepo.findOpenByTenantId(tenantId);
}

/**
 * Get the current open event for the tenant, or a structured domain failure.
 * Use when the operation requires an active event and must fail cleanly if none exists.
 */
export async function requireActiveEventForTenant(
  tenantId: string
): Promise<RequireActiveEventSuccess | RequireActiveEventFailure> {
  const event = await eventsRepo.findOpenByTenantId(tenantId);
  if (event) {
    return { ok: true, event };
  }
  return {
    ok: false,
    code: NO_ACTIVE_EVENT_CODE,
    message: "Nessun evento aperto per questo club. Apri una serata da Serate per operare sui tavoli.",
  };
}
```

### 11.2 `src/repos/events.repo.ts` (modified)

```ts
import { db } from "@/db";
import { events } from "@/db/schema";
import { eq, and, sql, ne, desc } from "drizzle-orm";
import type { Event } from "@/db/schema";

export type EventStatus = Event["status"];

/** Minimal payload to insert a new event (service supplies id, status, createdAt). */
export type InsertEvent = Pick<
  Event,
  "id" | "tenantId" | "formatId" | "locationId" | "name" | "dateStart" | "dateEnd" | "status" | "visibility" | "currency" | "createdAt"
> & { publicUrlToken?: string | null };

export async function create(data: InsertEvent): Promise<void> {
  await db.insert(events).values(data);
}

export async function findById(id: string): Promise<Pick<Event, "id" | "tenantId" | "status"> | null> {
  const row = await db.query.events.findFirst({
    where: eq(events.id, id),
    columns: { id: true, tenantId: true, status: true },
  });
  return row ?? null;
}

/** List all events for a tenant (for club Serate UI). */
export async function listByTenantId(tenantId: string): Promise<Event[]> {
  const rows = await db
    .select()
    .from(events)
    .where(eq(events.tenantId, tenantId))
    .orderBy(desc(events.dateStart));
  return rows;
}

/** Get full event by id (for detail page). Returns null if not found. */
export async function getById(id: string): Promise<Event | null> {
  const row = await db.query.events.findFirst({
    where: eq(events.id, id),
  });
  return row ?? null;
}

export async function updateStatus(id: string, status: EventStatus): Promise<void> {
  await db.update(events).set({ status }).where(eq(events.id, id));
}

export async function countOpenByTenantId(tenantId: string): Promise<number> {
  const result = await db
    .select({ count: sql<number>`count(*)` })
    .from(events)
    .where(and(eq(events.tenantId, tenantId), eq(events.status, "open")));
  return Number(result[0]?.count ?? 0);
}

/** Count open events for tenant excluding one event (e.g. the one we're transitioning to open). */
export async function countOpenByTenantIdExcluding(tenantId: string, excludeEventId: string): Promise<number> {
  const result = await db
    .select({ count: sql<number>`count(*)` })
    .from(events)
    .where(
      and(
        eq(events.tenantId, tenantId),
        eq(events.status, "open"),
        ne(events.id, excludeEventId)
      )
    );
  return Number(result[0]?.count ?? 0);
}

/** Return the one open event for the tenant, or null. Used by active-event resolver and live modules. */
export async function findOpenByTenantId(tenantId: string): Promise<Event | null> {
  const row = await db.query.events.findFirst({
    where: and(eq(events.tenantId, tenantId), eq(events.status, "open")),
  });
  return row ?? null;
}

/** Return the id of one open event for the tenant (excluding excludeEventId), or null. */
export async function findOneOpenEventIdExcluding(tenantId: string, excludeEventId: string): Promise<string | null> {
  const row = await db.query.events.findFirst({
    where: and(
      eq(events.tenantId, tenantId),
      eq(events.status, "open"),
      ne(events.id, excludeEventId)
    ),
    columns: { id: true },
  });
  return row?.id ?? null;
}
```

### 11.3 `src/db/schema.ts` (modified — excerpt: tableReservations and type exports)

Relevant additions only (rest of file unchanged). Table definition:

```ts
// --- Event operational: table reservations (per event, not club config) ---

export const tableReservations = sqliteTable("table_reservations", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  eventId: text("event_id").notNull().references(() => events.id),
  venueTableId: text("venue_table_id").notNull().references(() => venueTables.id),
  guestName: text("guest_name"),
  pax: integer("pax").notNull().default(0),
  status: text("status", {
    enum: ["RESERVED", "SEATED", "CANCELLED"],
  }).notNull().default("RESERVED"),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
```

Type exports added:

```ts
export type TableReservation = typeof tableReservations.$inferSelect;
export type NewTableReservation = typeof tableReservations.$inferInsert;
```

(Full `src/db/schema.ts` is 377 lines; the remainder is pre-existing tables and types.)

### 11.4 `drizzle/0017_table_reservations.sql` (created)

```sql
-- Event operational: table reservations (per event; club config stays in venue_tables/floorplans)
CREATE TABLE "table_reservations" (
  "id" text PRIMARY KEY NOT NULL,
  "tenant_id" text NOT NULL REFERENCES "tenants"("id"),
  "event_id" text NOT NULL REFERENCES "events"("id"),
  "venue_table_id" text NOT NULL REFERENCES "venue_tables"("id"),
  "guest_name" text,
  "pax" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'RESERVED' NOT NULL,
  "notes" text,
  "created_at" text NOT NULL,
  "updated_at" text NOT NULL
);
```

### 11.5 `drizzle/meta/_journal.json` (modified)

```json
{"version":"7","dialect":"sqlite","entries":[{"idx":0,"version":"6","when":1772067614317,"tag":"0000_chunky_catseye","breakpoints":true},{"idx":1,"version":"7","when":1772067700000,"tag":"0001_add_tenant_slug","breakpoints":true},{"idx":2,"version":"7","when":1772067800000,"tag":"0002_add_tenant_type","breakpoints":true},{"idx":3,"version":"7","when":1772067900000,"tag":"0003_add_email_verification_and_2fa","breakpoints":true},{"idx":4,"version":"7","when":1772068000000,"tag":"0004_add_pending_signups","breakpoints":true},{"idx":5,"version":"7","when":1772068100000,"tag":"0005_add_pending_users_and_tokens","breakpoints":true},{"idx":6,"version":"7","when":1772068300000,"tag":"0007_email_verification_tokens_cascade","breakpoints":true},{"idx":7,"version":"7","when":1772068400000,"tag":"0008_platform_admins_and_invites","breakpoints":true},{"idx":8,"version":"7","when":1772068500000,"tag":"0009_notifications","breakpoints":true},{"idx":9,"version":"7","when":1772068600000,"tag":"0010_events_one_open_per_tenant","breakpoints":true},{"idx":10,"version":"7","when":1772068700000,"tag":"0014_venue_structure_floorplans","breakpoints":true},{"idx":11,"version":"7","when":1772068800000,"tag":"0015_floorplan_templates_and_requests","breakpoints":true},{"idx":12,"version":"7","when":1772068900000,"tag":"0016_floorplan_objects_is_locked","breakpoints":true},{"idx":13,"version":"7","when":1772069000000,"tag":"0017_table_reservations","breakpoints":true}]}
```

### 11.6 `src/repos/table-reservations.repo.ts` (created)

```ts
import { db } from "@/db";
import { tableReservations } from "@/db/schema";
import { eq, and, asc } from "drizzle-orm";
import type { TableReservation } from "@/db/schema";

export type InsertTableReservation = Pick<
  TableReservation,
  | "id"
  | "tenantId"
  | "eventId"
  | "venueTableId"
  | "guestName"
  | "pax"
  | "status"
  | "notes"
  | "createdAt"
  | "updatedAt"
>;

/** List reservations for an event. Ordered by createdAt asc. */
export async function listByEventId(eventId: string): Promise<TableReservation[]> {
  return db
    .select()
    .from(tableReservations)
    .where(eq(tableReservations.eventId, eventId))
    .orderBy(asc(tableReservations.createdAt));
}

/** Get reservation by id. Returns null if not found. */
export async function getById(id: string): Promise<TableReservation | null> {
  const row = await db.query.tableReservations.findFirst({
    where: eq(tableReservations.id, id),
  });
  return row ?? null;
}

/** Get reservation by id and tenant (for auth). */
export async function getByIdAndTenantId(
  id: string,
  tenantId: string
): Promise<TableReservation | null> {
  const row = await db.query.tableReservations.findFirst({
    where: and(
      eq(tableReservations.id, id),
      eq(tableReservations.tenantId, tenantId)
    ),
  });
  return row ?? null;
}

/** Create a reservation. */
export async function create(data: InsertTableReservation): Promise<void> {
  await db.insert(tableReservations).values(data);
}
```

### 11.7 `src/services/reservations.service.ts` (created)

```ts
/**
 * Table reservations service. Event-aware: live operations use active event;
 * historical/detail operations use explicit eventId (validated tenant ownership).
 */

import * as activeEvent from "@/lib/active-event";
import * as eventsRepo from "@/repos/events.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";

export const NO_ACTIVE_EVENT_CODE = activeEvent.NO_ACTIVE_EVENT_CODE;

export type ListReservationsResult =
  | { ok: true; eventId: string; reservations: Awaited<ReturnType<typeof tableReservationsRepo.listByEventId>> }
  | { ok: false; code: typeof NO_ACTIVE_EVENT_CODE; message: string }
  | { ok: false; code: "EVENT_NOT_FOUND"; message: string };

/**
 * List reservations for a tenant. If eventId is provided, use that event (validate tenant).
 * If eventId is absent, resolve active event; if none, return NO_ACTIVE_EVENT.
 */
export async function listReservations(
  tenantId: string,
  eventId?: string | null
): Promise<ListReservationsResult> {
  if (eventId) {
    const event = await eventsRepo.getById(eventId);
    if (!event) {
      return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
    }
    if (event.tenantId !== tenantId) {
      return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
    }
    const reservations = await tableReservationsRepo.listByEventId(eventId);
    return { ok: true, eventId: event.id, reservations };
  }

  const required = await activeEvent.requireActiveEventForTenant(tenantId);
  if (!required.ok) {
    return { ok: false, code: required.code, message: required.message };
  }
  const reservations = await tableReservationsRepo.listByEventId(required.event.id);
  return { ok: true, eventId: required.event.id, reservations };
}

export type CreateReservationPayload = {
  venueTableId: string;
  guestName?: string | null;
  pax?: number | null;
  notes?: string | null;
  eventId?: string | null;
};

export type CreateReservationResult =
  | { ok: true; reservation: Awaited<ReturnType<typeof tableReservationsRepo.getById>> }
  | { ok: false; code: typeof NO_ACTIVE_EVENT_CODE; message: string }
  | { ok: false; code: "EVENT_NOT_FOUND"; message: string }
  | { ok: false; code: "VENUE_TABLE_NOT_FOUND"; message: string };

/**
 * Create a reservation. If eventId is provided, use it (validate tenant).
 * If eventId is absent, require active event. Validate venueTable belongs to tenant.
 */
export async function createReservation(
  tenantId: string,
  payload: CreateReservationPayload
): Promise<CreateReservationResult> {
  let eventId: string;

  if (payload.eventId) {
    const event = await eventsRepo.getById(payload.eventId);
    if (!event || event.tenantId !== tenantId) {
      return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
    }
    eventId = event.id;
  } else {
    const required = await activeEvent.requireActiveEventForTenant(tenantId);
    if (!required.ok) {
      return { ok: false, code: required.code, message: required.message };
    }
    eventId = required.event.id;
  }

  const venueTable = await venueTablesRepo.getByIdAndTenantId(
    payload.venueTableId,
    tenantId
  );
  if (!venueTable) {
    return {
      ok: false,
      code: "VENUE_TABLE_NOT_FOUND",
      message: "Tavolo non trovato o non appartiene a questo club",
    };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const pax = Number.isFinite(Number(payload.pax)) && Number(payload.pax) >= 0
    ? Math.round(Number(payload.pax))
    : 0;

  await tableReservationsRepo.create({
    id,
    tenantId,
    eventId,
    venueTableId: payload.venueTableId,
    guestName: payload.guestName?.trim() || null,
    pax,
    status: "RESERVED",
    notes: payload.notes?.trim() || null,
    createdAt: now,
    updatedAt: now,
  });

  const reservation = await tableReservationsRepo.getById(id);
  return { ok: true, reservation };
}
```

### 11.8 `src/app/api/club/[clubSlug]/reservations/route.ts` (created)

```ts
import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as reservationsService from "@/services/reservations.service";
import { NO_ACTIVE_EVENT_CODE } from "@/lib/active-event";

/**
 * GET /api/club/[clubSlug]/reservations?eventId=...
 * List table reservations. Tenant from clubSlug.
 * If eventId present: validate event belongs to tenant, return reservations for that event.
 * If eventId absent: resolve active event; if none, return 409 NO_ACTIVE_EVENT.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato", requestId),
      { status: 403 }
    );
  }

  const eventId = request.nextUrl.searchParams.get("eventId") || undefined;

  const result = await reservationsService.listReservations(tenant.id, eventId);

  if (result.ok) {
    return NextResponse.json(
      jsonSuccess(
        { eventId: result.eventId, reservations: result.reservations },
        requestId
      )
    );
  }

  if (result.code === NO_ACTIVE_EVENT_CODE) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  return NextResponse.json(
    jsonErrorStructured(result.code, result.message, requestId),
    { status: 404 }
  );
}

/**
 * POST /api/club/[clubSlug]/reservations
 * Create a table reservation. Tenant from clubSlug.
 * Body: { venueTableId, guestName?, pax?, notes?, eventId? }
 * If eventId absent: require active event (409 if none).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, FLOORPLAN_CONFIG_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner o manager possono creare prenotazioni", requestId),
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }

  const venueTableId = typeof body.venueTableId === "string" ? body.venueTableId.trim() : "";
  if (!venueTableId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "venueTableId is required", requestId),
      { status: 400 }
    );
  }

  const result = await reservationsService.createReservation(tenant.id, {
    venueTableId,
    guestName:
      body.guestName === undefined || body.guestName === null
        ? null
        : typeof body.guestName === "string"
          ? body.guestName
          : null,
    pax:
      body.pax === undefined || body.pax === null
        ? undefined
        : Number.isFinite(Number(body.pax))
          ? Number(body.pax)
          : undefined,
    notes:
      body.notes === undefined || body.notes === null
        ? null
        : typeof body.notes === "string"
          ? body.notes
          : null,
    eventId:
      body.eventId === undefined || body.eventId === null
        ? null
        : typeof body.eventId === "string"
          ? body.eventId
          : null,
  });

  if (result.ok) {
    return NextResponse.json(
      jsonSuccess(result.reservation, requestId),
      { status: 201 }
    );
  }

  if (result.code === NO_ACTIVE_EVENT_CODE) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 409 }
    );
  }

  if (result.code === "EVENT_NOT_FOUND") {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 404 }
    );
  }

  return NextResponse.json(
    jsonErrorStructured(result.code, result.message, requestId),
    { status: 400 }
  );
}
```

### 11.9 `src/app/app/club/ClubNav.tsx` (modified)

```tsx
"use client";

import Link from "next/link";
import { usePathname, useParams } from "next/navigation";
import styles from "./club.module.css";

export function ClubNav() {
  const pathname = usePathname();
  const params = useParams();
  const clubSlug = params?.clubSlug as string | undefined;

  const dashboardHref = clubSlug ? `/app/club/${clubSlug}` : "/app/club";
  const layoutRequestHref = clubSlug ? `/app/club/${clubSlug}/layout-request` : "/app/club/layout-request";
  const serateHref = clubSlug ? `/app/club/${clubSlug}/serate` : "/app/club";
  const sediHref = clubSlug ? `/app/club/${clubSlug}/sedi` : "/app/club";
  const piantineHref = clubSlug ? `/app/club/${clubSlug}/piantine` : "/app/club";
  const tavoliHref = clubSlug ? `/app/club/${clubSlug}/tavoli` : "/app/club";

  const navItems = [
    { href: dashboardHref, label: "Dashboard" },
    { href: serateHref, label: "Serate" },
    { href: tavoliHref, label: "Tavoli" },
    { href: sediHref, label: "Sedi" },
    { href: piantineHref, label: "Piantine" },
    { href: layoutRequestHref, label: "Richiesta piantina" },
  ] as const;

  return (
    <nav className={styles.sidebar} aria-label="Area locale">
      <ul className={styles.navList}>
        {navItems.map(({ href, label }) => {
          const isActive =
            href === dashboardHref
              ? pathname === href
              : pathname.startsWith(href);
          return (
            <li key={href} className={styles.navItem}>
              <Link
                href={href}
                className={`${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
```

### 11.10 `src/app/app/club/[clubSlug]/tavoli/page.tsx` (created)

```tsx
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";
import { getActiveEventForTenant } from "@/lib/active-event";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as reservationsService from "@/services/reservations.service";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import { TavoliClient } from "./TavoliClient";
import styles from "../../club.module.css";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function TavoliPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const activeEvent = await getActiveEventForTenant(tenant.id);
  const canManage = FLOORPLAN_CONFIG_ROLES.includes(
    ctx.membership.role as (typeof FLOORPLAN_CONFIG_ROLES)[number]
  );

  if (!activeEvent) {
    return (
      <>
        <h1 className={`h1 ${styles.pageTitle}`}>Tavoli e prenotazioni</h1>
        <TavoliClient
          clubSlug={clubSlug}
          noActiveEvent={true}
          eventId={null}
          initialReservations={[]}
          tables={[]}
          canManage={canManage}
        />
      </>
    );
  }

  const listResult = await reservationsService.listReservations(
    tenant.id,
    activeEvent.id
  );
  const reservations = listResult.ok ? listResult.reservations : [];
  const tables = await venueTablesRepo.listByTenantId(tenant.id);

  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Tavoli e prenotazioni</h1>
      <p className={styles.pageDesc}>
        Prenotazioni per la serata aperta: <strong>{activeEvent.name}</strong>
      </p>
      <TavoliClient
        clubSlug={clubSlug}
        noActiveEvent={false}
        eventId={activeEvent.id}
        initialReservations={reservations}
        tables={tables}
        canManage={canManage}
      />
    </>
  );
}
```

### 11.11 `src/app/app/club/[clubSlug]/tavoli/TavoliClient.tsx` (created)

```tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import styles from "../../club.module.css";

type Reservation = {
  id: string;
  eventId: string;
  venueTableId: string;
  guestName: string | null;
  pax: number;
  status: string;
  notes: string | null;
};

type Table = {
  id: string;
  code: string;
  name: string | null;
  capacity: number | null;
};

type Props = {
  clubSlug: string;
  noActiveEvent: boolean;
  eventId: string | null;
  initialReservations: Reservation[];
  tables: Table[];
  canManage: boolean;
};

export function TavoliClient({
  clubSlug,
  noActiveEvent,
  eventId,
  initialReservations,
  tables,
  canManage,
}: Props) {
  const [reservations, setReservations] = useState<Reservation[]>(initialReservations);
  const [guestName, setGuestName] = useState("");
  const [pax, setPax] = useState("");
  const [notes, setNotes] = useState("");
  const [venueTableId, setVenueTableId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (noActiveEvent) {
    return (
      <div className={styles.card} style={{ maxWidth: "32rem" }}>
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-4)" }}>
          Non c&apos;è alcuna serata aperta. Per gestire tavoli e prenotazioni apri una serata dalla sezione Serate.
        </p>
        <Link href={`/app/club/${clubSlug}/serate`} className="btn primary">
          Vai a Serate
        </Link>
      </div>
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!eventId || !venueTableId.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueTableId: venueTableId.trim(),
          guestName: guestName.trim() || null,
          pax: pax.trim() ? Math.max(0, parseInt(pax, 10) || 0) : 0,
          notes: notes.trim() || null,
          eventId,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok && data?.data) {
        setReservations((prev) => [...prev, data.data]);
        setGuestName("");
        setPax("");
        setNotes("");
        setVenueTableId("");
        return;
      }
      const err = data?.error;
      const msg =
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore durante la creazione";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.sectionStack}>
      <section>
        <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
          Prenotazioni
        </h2>
        {reservations.length === 0 ? (
          <p className={styles.pageDesc}>Nessuna prenotazione per questa serata.</p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {reservations.map((r) => (
              <li
                key={r.id}
                style={{
                  padding: "var(--space-2) var(--space-3)",
                  background: "var(--surface)",
                  borderRadius: "var(--r-m)",
                  marginBottom: "var(--space-2)",
                  fontSize: 14,
                }}
              >
                Tavolo {tables.find((t) => t.id === r.venueTableId)?.code ?? r.venueTableId}
                {r.guestName ? ` — ${r.guestName}` : ""}
                {r.pax > 0 ? ` (${r.pax} pax)` : ""}
                <span style={{ color: "var(--muted)", marginLeft: "var(--space-2)" }}>
                  {r.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManage && eventId && tables.length > 0 && (
        <section style={{ marginTop: "var(--space-6)" }}>
          <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)" }}>
            Nuova prenotazione
          </h2>
          <form onSubmit={handleCreate} className={styles.formStack} style={{ maxWidth: "24rem" }}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-table">
                Tavolo
              </label>
              <select
                id="tavoli-table"
                className={styles.fieldSelect}
                value={venueTableId}
                onChange={(e) => setVenueTableId(e.target.value)}
                required
              >
                <option value="">Seleziona tavolo</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code}
                    {t.name ? ` — ${t.name}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-guest">
                Ospite
              </label>
              <input
                id="tavoli-guest"
                type="text"
                className={styles.fieldInput}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Nome ospite"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-pax">
                Pax
              </label>
              <input
                id="tavoli-pax"
                type="number"
                min={0}
                className={styles.fieldInput}
                value={pax}
                onChange={(e) => setPax(e.target.value)}
                placeholder="0"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="tavoli-notes">
                Note
              </label>
              <input
                id="tavoli-notes"
                type="text"
                className={styles.fieldInput}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note"
              />
            </div>
            {error && (
              <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{error}</p>
            )}
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? "Salvataggio…" : "Crea prenotazione"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
```

### 11.12 `src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx` (modified)

```tsx
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { SERATA_OPERATIONAL_ROLES } from "@/lib/session";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import * as formatsRepo from "@/repos/formats.repo";
import * as reservationsService from "@/services/reservations.service";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import { db } from "@/db";
import { locations } from "@/db/schema";
import { eq } from "drizzle-orm";
import { EventDetailClient } from "./EventDetailClient";
import { EventTavoliSection } from "./EventTavoliSection";
import styles from "../../../club.module.css";

type Props = { params: Promise<{ clubSlug: string; eventId: string }> };

export default async function SerateDetailPage({ params }: Props) {
  const { clubSlug, eventId } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const event = await eventsRepo.getById(eventId);
  if (!event || event.tenantId !== tenant.id) notFound();

  const [format, locationRow] = await Promise.all([
    event.formatId ? formatsRepo.getById(event.formatId) : null,
    event.locationId
      ? db.query.locations.findFirst({
          where: eq(locations.id, event.locationId),
          columns: { name: true },
        })
      : null,
  ]);

  const locationName = locationRow?.name ?? null;

  const listRes = await reservationsService.listReservations(tenant.id, event.id);
  const reservations = listRes.ok ? listRes.reservations : [];
  const tables = await venueTablesRepo.listByTenantId(tenant.id);

  const canManage = SERATA_OPERATIONAL_ROLES.includes(ctx.membership.role as (typeof SERATA_OPERATIONAL_ROLES)[number]);
  const canManageTavoli = FLOORPLAN_CONFIG_ROLES.includes(ctx.membership.role as (typeof FLOORPLAN_CONFIG_ROLES)[number]);

  return (
    <>
      <p style={{ marginBottom: "var(--space-4)" }}>
        <Link href={`/app/club/${clubSlug}/serate`} className="nav-link" style={{ fontSize: 14 }}>
          ← Torna alle Serate
        </Link>
      </p>
      <h1 className={`h1 ${styles.pageTitle}`}>{event.name}</h1>
      <EventDetailClient
        event={event}
        format={format ? { id: format.id, name: format.name, description: format.description } : null}
        locationName={locationName}
        clubSlug={clubSlug}
        canManage={canManage}
      />
      <EventTavoliSection
        clubSlug={clubSlug}
        eventId={event.id}
        initialReservations={reservations}
        tables={tables}
        canManage={canManageTavoli}
      />
    </>
  );
}
```

### 11.13 `src/app/app/club/[clubSlug]/serate/[eventId]/EventTavoliSection.tsx` (created)

```tsx
"use client";

import { useState } from "react";
import styles from "../../../club.module.css";

type Reservation = {
  id: string;
  eventId: string;
  venueTableId: string;
  guestName: string | null;
  pax: number;
  status: string;
  notes: string | null;
};

type Table = {
  id: string;
  code: string;
  name: string | null;
  capacity: number | null;
};

type Props = {
  clubSlug: string;
  eventId: string;
  initialReservations: Reservation[];
  tables: Table[];
  canManage: boolean;
};

export function EventTavoliSection({
  clubSlug,
  eventId,
  initialReservations,
  tables,
  canManage,
}: Props) {
  const [reservations, setReservations] = useState<Reservation[]>(initialReservations);
  const [guestName, setGuestName] = useState("");
  const [pax, setPax] = useState("");
  const [notes, setNotes] = useState("");
  const [venueTableId, setVenueTableId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!venueTableId.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueTableId: venueTableId.trim(),
          guestName: guestName.trim() || null,
          pax: pax.trim() ? Math.max(0, parseInt(pax, 10) || 0) : 0,
          notes: notes.trim() || null,
          eventId,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok && data?.data) {
        setReservations((prev) => [...prev, data.data]);
        setGuestName("");
        setPax("");
        setNotes("");
        setVenueTableId("");
        return;
      }
      const err = data?.error;
      const msg =
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore durante la creazione";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="tavoli-heading" style={{ marginTop: "var(--space-8)" }}>
      <h2 id="tavoli-heading" className={styles.cardTitle} style={{ marginBottom: "var(--space-4)", fontSize: "1.1rem" }}>
        Tavoli e prenotazioni
      </h2>
      {reservations.length === 0 ? (
        <p className={styles.pageDesc}>Nessuna prenotazione per questa serata.</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {reservations.map((r) => (
            <li
              key={r.id}
              style={{
                padding: "var(--space-2) var(--space-3)",
                background: "var(--surface)",
                borderRadius: "var(--r-m)",
                marginBottom: "var(--space-2)",
                fontSize: 14,
              }}
            >
              Tavolo {tables.find((t) => t.id === r.venueTableId)?.code ?? r.venueTableId}
              {r.guestName ? ` — ${r.guestName}` : ""}
              {r.pax > 0 ? ` (${r.pax} pax)` : ""}
              <span style={{ color: "var(--muted)", marginLeft: "var(--space-2)" }}>
                {r.status}
              </span>
            </li>
          ))}
        </ul>
      )}

      {canManage && tables.length > 0 && (
        <div style={{ marginTop: "var(--space-6)" }}>
          <h3 className={styles.cardTitle} style={{ marginBottom: "var(--space-3)", fontSize: "1rem" }}>
            Nuova prenotazione
          </h3>
          <form onSubmit={handleCreate} className={styles.formStack} style={{ maxWidth: "24rem" }}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="event-tavoli-table">
                Tavolo
              </label>
              <select
                id="event-tavoli-table"
                className={styles.fieldSelect}
                value={venueTableId}
                onChange={(e) => setVenueTableId(e.target.value)}
                required
              >
                <option value="">Seleziona tavolo</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code}
                    {t.name ? ` — ${t.name}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="event-tavoli-guest">
                Ospite
              </label>
              <input
                id="event-tavoli-guest"
                type="text"
                className={styles.fieldInput}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Nome ospite"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="event-tavoli-pax">
                Pax
              </label>
              <input
                id="event-tavoli-pax"
                type="number"
                min={0}
                className={styles.fieldInput}
                value={pax}
                onChange={(e) => setPax(e.target.value)}
                placeholder="0"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="event-tavoli-notes">
                Note
              </label>
              <input
                id="event-tavoli-notes"
                type="text"
                className={styles.fieldInput}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note"
              />
            </div>
            {error && (
              <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{error}</p>
            )}
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? "Salvataggio…" : "Crea prenotazione"}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
```

### 11.14 `src/app/app/club/[clubSlug]/serate/[eventId]/EventDetailClient.tsx` (modified)

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../../club.module.css";

type EventDetail = {
  id: string;
  name: string;
  dateStart: string;
  dateEnd: string;
  status: string;
  visibility: string;
  currency: string;
  formatId?: string | null;
};

type FormatDetail = { id: string; name: string; description?: string | null } | null;

type Props = {
  event: EventDetail;
  format: FormatDetail;
  locationName: string | null;
  clubSlug: string;
  canManage: boolean;
};

export function EventDetailClient({ event, format, locationName, clubSlug, canManage }: Props) {
  const router = useRouter();
  const [transitioning, setTransitioning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleTransition(newStatus: "open" | "closed") {
    setError(null);
    setTransitioning(true);
    try {
      const res = await fetch(`/api/events/${event.id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data.ok) {
        router.refresh();
        return;
      }
      const msg = data?.error?.message ?? data?.error ?? "Errore";
      setError(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setTransitioning(false);
    }
  }

  return (
    <>
      <section aria-labelledby="panoramica-heading">
        <h2 id="panoramica-heading" className={styles.cardTitle} style={{ marginBottom: "var(--space-4)", fontSize: "1.1rem" }}>
          Panoramica
        </h2>
        <div className={styles.card} style={{ maxWidth: "36rem" }}>
          <dl style={{ display: "grid", gap: "var(--space-3)", margin: 0 }}>
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Nome</dt>
              <dd style={{ margin: 0, fontSize: 16 }}>{event.name}</dd>
            </div>
            {format && (
              <div>
                <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Format</dt>
                <dd style={{ margin: 0, color: "var(--muted)" }}>{format.name}{format.description ? ` — ${format.description}` : ""}</dd>
              </div>
            )}
            {locationName && (
              <div>
                <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Sede</dt>
                <dd style={{ margin: 0, color: "var(--muted)" }}>{locationName}</dd>
              </div>
            )}
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Data e ora inizio</dt>
              <dd style={{ margin: 0, color: "var(--muted)" }}>
                {new Date(event.dateStart).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}
              </dd>
            </div>
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Data e ora fine</dt>
              <dd style={{ margin: 0, color: "var(--muted)" }}>
                {new Date(event.dateEnd).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}
              </dd>
            </div>
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Stato</dt>
              <dd style={{ margin: 0 }}>{event.status}</dd>
            </div>
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Visibilità</dt>
              <dd style={{ margin: 0 }}>{event.visibility}</dd>
            </div>
            <div>
              <dt className={styles.fieldLabel} style={{ marginBottom: "var(--space-1)" }}>Valuta</dt>
              <dd style={{ margin: 0 }}>{event.currency}</dd>
            </div>
          </dl>

          {error && (
            <p style={{ color: "var(--error, #ef4444)", fontSize: 14, marginTop: "var(--space-4)" }}>{error}</p>
          )}

          {canManage && (
            <div style={{ marginTop: "var(--space-6)", display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
              {(event.status === "scheduled") && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={transitioning}
                  onClick={() => handleTransition("open")}
                >
                  {transitioning ? "..." : "Apri serata"}
                </button>
              )}
              {event.status === "open" && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={transitioning}
                  onClick={() => handleTransition("closed")}
                >
                  {transitioning ? "..." : "Chiudi serata"}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <p style={{ marginTop: "var(--space-6)", fontSize: 13, color: "var(--muted)" }}>
        Le sezioni Liste PR, Staff e Note saranno disponibili nelle prossime versioni.
      </p>
    </>
  );
}
```

Note: The only change from the previous version is the placeholder paragraph text: from “Le sezioni Tavoli, Liste PR, Staff e Note…” to “Le sezioni Liste PR, Staff e Note…” (Tavoli is now implemented).

---

## 12. Potential Weak Points

- **No index on `table_reservations.event_id`:** List-by-event is the main query. For large reservation counts per event, an index on `event_id` (and optionally `tenant_id`) could help. Not critical at current scale.
- **No DB-level tenant consistency:** The DB does not enforce that `table_reservations.tenant_id` matches `events.tenant_id` or `venue_tables.tenant_id`. Consistency is enforced in the service. A bug or a future code path that bypasses the service could theoretically insert inconsistent data. Mitigation: all writes go through the same service; no direct repo usage from routes.
- **Duplicate UI logic:** `TavoliClient` and `EventTavoliSection` share similar form and list structure (and similar types). Could be refactored into a shared presentational component to reduce drift and duplication.
- **RBAC reuse of FLOORPLAN_CONFIG_ROLES:** Reservations use the same roles as floorplan config (owner, manager). If the product later wants different roles for “create reservation” (e.g. staff), a separate constant or policy would be needed. Documented as an intentional choice for Step 7.
- **List reservations by event only:** The repo only supports `listByEventId`. There is no “list all reservations for tenant” or “list by venue table.” Acceptable for current scope; add later if needed.
- **No PATCH/DELETE for reservations:** Step 7 only adds list and create. Update/cancel (e.g. status to CANCELLED or SEATED) would require new endpoints and possibly RBAC clarification.
- **Event detail loads reservations for any event status:** The event detail page loads reservations for the event regardless of status (draft, scheduled, open, closed, cancelled). That is by design (historical view) but worth noting if “only open events can have reservations” is ever desired as a rule.

---

*End of report. No code or IMPLEMENTATION_ROADMAP.md was modified.*
