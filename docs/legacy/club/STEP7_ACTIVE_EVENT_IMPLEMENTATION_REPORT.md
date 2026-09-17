> **DOCUMENTO SUPERATO (TS-0.4, 17/09/2026).** Archiviato in `docs/legacy/club/` come
> riferimento storico del solo verticale Club. La fonte di verità su architettura,
> sequenza di lavoro e decisioni è `docs/TAVO_SYSTEM_ROADMAP.md`; le decisioni superate
> sono elencate in `docs/adr/ADR-001-tavo-system.md`. Il contenuto sottostante è
> congelato e non va aggiornato.

# Step 7 — Active Event Context (Tables / Reservations) — Implementation Report

## 1. Summary

Step 7 makes **Tables / Reservations** the first live module that explicitly uses the tenant’s **active event** (the single open event per tenant). The backend resolves the active event in one place and uses it for live operations; historical views use an explicit `eventId` that is validated for the tenant.

---

## 2. Architectural decisions

### 2.1 Active event resolver

- **Location:** `src/lib/active-event.ts`
- **Functions:**
  - `getActiveEventForTenant(tenantId)`: returns the open event or `null`.
  - `requireActiveEventForTenant(tenantId)`: returns the open event or a structured failure `{ ok: false, code: "NO_ACTIVE_EVENT", message }`.
- **Implementation:** Uses existing `events.repo.findOpenByTenantId(tenantId)` (added in this step). No duplication of “find open event” logic; one place in the repo, one module for callers.
- **Reuse:** Any future live module (payments, PR, cambusa, etc.) can use `getActiveEventForTenant` or `requireActiveEventForTenant` without reimplementing resolution.

### 2.2 Separation: club config vs event operations

- **Club configuration (unchanged):** `floorplans`, `floorplan_objects`, `venue_tables` — layout and table definitions per tenant/location. No `eventId`; used for setup and floorplan editor.
- **Event operational (new):** `table_reservations` — one row per reservation for a given event. Columns: `eventId`, `tenantId`, `venueTableId`, `guestName`, `pax`, `status` (RESERVED, SEATED, CANCELLED), `notes`. Live data is always tied to an event.

So: **venue_tables** = which tables exist (config). **table_reservations** = who is assigned to which table for a given event (operational).

### 2.3 Event resolution pattern (Pattern B)

- **Chosen pattern:** Optional `eventId` on the reservation API.
  - **No `eventId`:** backend resolves active event; if none, returns `NO_ACTIVE_EVENT` (409).
  - **With `eventId`:** backend checks that the event exists and belongs to the tenant, then uses it (e.g. event detail / historical view).
- **Rationale:** One set of endpoints (GET/POST `/api/club/[clubSlug]/reservations`) supports both “live” (no `eventId`) and “for this event” (with `eventId`). Tenant is always from `clubSlug`; no client-supplied tenantId. Matches existing club slug-based APIs (e.g. floorplan-requests, floorplans).

### 2.4 “No active event” behaviour

- **Backend:** When an operation requires an active event and there is none, the API returns **409 Conflict** with:
  - `error: { code: "NO_ACTIVE_EVENT", message: "Nessun evento aperto per questo club. ..." }`
- **Frontend:** The Tavoli live page (`/app/club/[clubSlug]/tavoli`) is server-rendered; if `getActiveEventForTenant` returns `null`, the page renders a clear fallback: “Non c'è alcuna serata aperta” and a CTA “Vai a Serate” linking to `/app/club/[clubSlug]/serate`. No fake live data.

---

## 3. Files modified / created

| File | Change |
|------|--------|
| `src/repos/events.repo.ts` | Added `findOpenByTenantId(tenantId)` returning full `Event \| null`. |
| `src/lib/active-event.ts` | **New.** Resolver: `getActiveEventForTenant`, `requireActiveEventForTenant`. |
| `src/db/schema.ts` | Added `tableReservations` table and `TableReservation` / `NewTableReservation` types. |
| `drizzle/0017_table_reservations.sql` | **New.** Migration creating `table_reservations`. |
| `drizzle/meta/_journal.json` | Registered `0017_table_reservations`. |
| `src/repos/table-reservations.repo.ts` | **New.** `listByEventId`, `getById`, `getByIdAndTenantId`, `create`. |
| `src/services/reservations.service.ts` | **New.** `listReservations(tenantId, eventId?)`, `createReservation(tenantId, payload)` with event resolution and validation. |
| `src/app/api/club/[clubSlug]/reservations/route.ts` | **New.** GET (optional `eventId`), POST (optional `eventId` in body); tenant from slug; 409 for NO_ACTIVE_EVENT. |
| `src/app/app/club/ClubNav.tsx` | Added “Tavoli” link to `/app/club/[clubSlug]/tavoli`. |
| `src/app/app/club/[clubSlug]/tavoli/page.tsx` | **New.** Server page: resolves active event; passes either fallback or reservations + tables to client. |
| `src/app/app/club/[clubSlug]/tavoli/TavoliClient.tsx` | **New.** Renders no-active-event fallback or list + create form (owner/manager). |
| `src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx` | Fetches reservations and tables for event; passes to `EventTavoliSection`; RBAC for tavoli (FLOORPLAN_CONFIG_ROLES). |
| `src/app/app/club/[clubSlug]/serate/[eventId]/EventTavoliSection.tsx` | **New.** Section on event detail: list reservations for this event + create form (explicit `eventId`). |
| `src/app/app/club/[clubSlug]/serate/[eventId]/EventDetailClient.tsx` | Placeholder text updated: “Liste PR, Staff e Note” (Tavoli no longer in “coming later”). |

---

## 4. API contracts

- **GET `/api/club/[clubSlug]/reservations`**
  - Query: `eventId` optional.
  - Without `eventId`: uses active event; 409 + `NO_ACTIVE_EVENT` if none.
  - With `eventId`: event must exist and belong to tenant; 404 otherwise.
  - Response: `{ ok: true, data: { eventId, reservations }, requestId }` or standard error envelope.

- **POST `/api/club/[clubSlug]/reservations`**
  - Body: `venueTableId` (required), `guestName`, `pax`, `notes`, `eventId` (all optional).
  - Without `eventId`: uses active event; 409 if none.
  - With `eventId`: event must belong to tenant; `venueTableId` must belong to tenant.
  - Response: 201 + reservation object or standard error envelope.

All responses use the existing envelope `{ ok, data | error, requestId }`. Tenant is always derived from `clubSlug`; no client-supplied tenantId.

---

## 5. Assumptions and notes

- **Reservations only:** Step 7 introduces **table reservations** (event-scoped) and does not change existing **venue_tables** (config) or floorplan/tables configuration APIs. Table “state” (e.g. Free/Reserved/Occupied) beyond a simple reservation list can be added later.
- **RBAC:** Creating reservations uses `FLOORPLAN_CONFIG_ROLES` (owner, manager) to align with who can manage floorplans/tables. Listing reservations is allowed to any club member (requireMembership).
- **Event detail vs live:** Event detail page always has an explicit `eventId` (from the route). The Tavoli section there uses that `eventId` when calling the service/API, so it works for any event (draft, scheduled, open, closed) for historical/context view. The live “Tavoli” page uses no `eventId` and therefore requires an active event.
- **Migration:** `0017_table_reservations.sql` creates `table_reservations` with FKs to `tenants`, `events`, `venue_tables`. Existing events and venue_tables are unchanged.

---

## 6. Smoke test checklist

Use this for manual verification after deployment.

### 6.1 Tenant with an active event

1. As owner/manager, open a club and ensure one event has status **open** (Serate → open a scheduled event).
2. Go to **Tavoli** (`/app/club/[clubSlug]/tavoli`). You should see the active event name and an empty list (or existing reservations).
3. If the club has at least one venue table (from Piantine/sedi flow), create a reservation: select table, optional guest name, pax, notes; submit. List should update with the new reservation.
4. Call `GET /api/club/[clubSlug]/reservations` (no query). Expect 200 and `data.eventId` equal to the open event id and `data.reservations` array.

### 6.2 Tenant without an active event

1. As owner/manager, ensure no event is open (e.g. close the only open event or use a club with only draft/scheduled/closed events).
2. Go to **Tavoli** (`/app/club/[clubSlug]/tavoli`). You should see the fallback: “Non c'è alcuna serata aperta” and the “Vai a Serate” button. No reservation list, no create form.
3. Call `GET /api/club/[clubSlug]/reservations` (no query). Expect **409** and `error.code === "NO_ACTIVE_EVENT"`.
4. Call `POST /api/club/[clubSlug]/reservations` with `{ venueTableId: "some-id" }` (no eventId). Expect **409** and `NO_ACTIVE_EVENT`.

### 6.3 Explicit eventId (same tenant)

1. As owner/manager, go to **Serate** → open an event detail (`/app/club/[clubSlug]/serate/[eventId]`).
2. Scroll to “Tavoli e prenotazioni”. You should see reservations for **this** event (if any) and the create form. Create a reservation; it should appear in the list and be stored for this `eventId`.
3. Call `GET /api/club/[clubSlug]/reservations?eventId=[thatEventId]`. Expect 200 and `data.eventId === thatEventId` and reservations for that event only.

### 6.4 Explicit eventId from another tenant (rejected)

1. With two clubs (two tenants) and an event A in tenant 1, call `GET /api/club/[clubSlug2]/reservations?eventId=[eventA-id]` where `clubSlug2` is the slug of tenant 2. Expect **404** (event not found / not in this tenant).
2. Same for POST with `eventId: eventA-id` from a session in tenant 2: expect 404 or 400 so that no reservation is created for another tenant’s event.

### 6.5 Reservation/table flow only with valid event context

1. Create reservation from **Tavoli** (live) with no `eventId`: backend uses active event; reservation has `eventId` of the open event.
2. Create reservation from **event detail** with `eventId` in body: reservation has that `eventId`. Changing the eventId in the request to another tenant’s event must be rejected (404).
3. Ensure `venueTableId` is validated: use a non-existent or another-tenant table id; expect 400/404 and no insert.

---

## 7. Verification

- Build: `npm run build` succeeds.
- Migrations: `npm run db:migrate` applies `0017_table_reservations.sql`.
- No changes to Steps 1–6: event lifecycle, one-open-per-tenant, Serate UI, Format, slug-based club routes unchanged. No edits to `IMPLEMENTATION_ROADMAP.md`.
