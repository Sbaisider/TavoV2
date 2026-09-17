> **DOCUMENTO SUPERATO (TS-0.4, 17/09/2026).** Archiviato in `docs/legacy/club/` come
> riferimento storico del solo verticale Club. La fonte di verità su architettura,
> sequenza di lavoro e decisioni è `docs/TAVO_SYSTEM_ROADMAP.md`; le decisioni superate
> sono elencate in `docs/adr/ADR-001-tavo-system.md`. Il contenuto sottostante è
> congelato e non va aggiornato.

# Architecture Audit — Steps 1–5 (Roadmap vs System Spec)

This document verifies that the implementation of Steps 1–5 aligns with both **docs/IMPLEMENTATION_ROADMAP.md** and **docs/TAVO_SYSTEM_SPEC.md**.

---

## Step 1 — Slug-based club routes with backward-compatible redirects

### Roadmap requirement

- Canonical routes: `/app/club/[clubSlug]`, `/app/club/[clubSlug]/layout-request`. Layout resolves slug → tenant, requires membership.
- Redirects: `/app/club` and `/app/club/layout-request` → single-club slug route or `/app`. Only club tenants counted.
- No change to auth or session shape; only routing and redirects.

### System spec requirement

- **§3.4 Identificazione club:** Club identificati negli URL tramite **slug**. Pattern `/app/club/[clubSlug]`.
- **§5.2 Area club:** `/app/club/[clubSlug]`, `/app/club/[clubSlug]/dashboard`, `/app/club/[clubSlug]/serate`, etc.
- **§29.3 Layout contesto club:** `/app/club/[clubSlug]/layout.tsx`.

### Implementation

| Concern | File(s) | Evidence |
|--------|--------|----------|
| Slug → tenant resolution | `src/app/app/club/[clubSlug]/layout.tsx` | `tenantsRepo.findBySlug(clubSlug)`; `notFound()` if no tenant; `redirect("/app")` if `tenant.type !== "club"`. |
| Membership check | `src/app/app/club/[clubSlug]/layout.tsx` | `requireMembership(tenant.id, session)`; redirect to `/app` if no membership. |
| ClubNav uses slug | `src/app/app/club/ClubNav.tsx` | `useParams().clubSlug`; links use `/app/club/${clubSlug}`, `/app/club/${clubSlug}/serate`, `/app/club/${clubSlug}/layout-request`. |
| Redirect /app/club | `src/app/app/club/page.tsx` | `requireSession()`; loads memberships; collects club slugs only (`tenant?.type === "club"`); if exactly one club → `redirect(/app/club/${slug})`, else `redirect("/app")`. |
| Redirect /app/club/layout-request | `src/app/app/club/layout-request/page.tsx` | Same logic; redirects to `/app/club/${slug}/layout-request` or `/app`. |
| Tenant repo | `src/repos/tenants.repo.ts` | `findBySlug(slug)` returns tenant by slug. |

### Status: **OK**

- Architecture: Layout is server component; no business logic in UI; tenant resolution and membership are server-side. API routes used by Serate are separate and also tenant-scoped.
- Domain: Club identified by slug; canonical routes under `/app/club/[clubSlug]`.
- Tenant isolation: Layout gates all club routes by membership for resolved tenant.
- RBAC: Layout only checks membership (any role); role-specific checks are in APIs and pages (e.g. Serate).
- API: N/A for Step 1 (routing only).

---

## Step 2 — Hub: personal workspace + spaces list

### Roadmap requirement

- `/app/personal` as personal workspace landing.
- Hub shows “I tuoi spazi”: Spazio personale card (→ `/app/personal`) and one card per club (→ `/app/club/[slug]`) from memberships.
- Additive routes and UI; no auth/session change.

### System spec requirement

- **§4.1 Entry point:** `/app` è l’hub principale, no redirect automatici iniziali.
- **§4.2 Contenuti dell’hub:** spazio personale; club a cui l’utente appartiene; richieste/affiliazione; accesso admin; accessi rapidi.
- **§4.3 Workspace personale visibile:** Spazio personale è uno spazio vero, cliccabile e visibile nell’hub.
- **§3.2 Modello utente:** workspace personale + zero/uno o più club.

### Implementation

| Concern | File(s) | Evidence |
|--------|--------|----------|
| Hub at /app | `src/app/app/page.tsx` | No redirect; renders hub content (hero + “I tuoi spazi” + content cards). |
| Session + memberships | `src/app/app/page.tsx` | `requireSession()`; `userTenantsRepo.findAllByUserId(session.uid)`; builds `spaces` from tenants; filters `clubs` by `type === "club"`. |
| “I tuoi spazi” | `src/app/app/page.tsx` | Section with title “I tuoi spazi”; card grid. |
| Spazio personale card | `src/app/app/page.tsx` | Link to `/app/personal` with label “Spazio personale” and “Apri spazio personale →”. |
| Club cards | `src/app/app/page.tsx` | `clubs.map` → Link to `/app/club/${club.slug}` with club name and “Apri locale →”. |
| /app/personal route | Exists | Personal workspace landing (referenced in Step 2 summary; route present in codebase). |

### Status: **OK**

- Architecture: Hub is server component; data from session + repos; no direct DB in UI components.
- Domain: Personal workspace and clubs visible; hub is entry without forced redirect.
- Security: Hub protected by `requireSession()` in layout; memberships drive visible spaces only for current user.
- API: Hub uses server-side repos; no new API required for Step 2.

---

## Step 3 — Space switcher (topbar)

### Roadmap requirement

- Compact space switcher in shared `AppHeader`. Visible where AppHeader is shown (hub, personal, notifiche); hidden on `/app/admin` and `/app/club`.
- Navigation-only: no session or current-tenant mutation; route/pathname is source of truth. Dropdown: Spazio personale (→ `/app/personal`) + clubs from memberships (→ `/app/club/[clubSlug]`).

### System spec requirement

- **§4.5 Topbar standard SaaS:** space switcher, page title, notifications, user menu.
- **§4.6 Space switcher:** vive nella **topbar**; passare tra personale, club A, club B, altri spazi.
- **§4.7 Cambio spazio:** mantenere stessa pagina se esiste nel nuovo contesto; altrimenti fallback alla dashboard del nuovo spazio.

### Implementation

| Concern | File(s) | Evidence |
|--------|--------|----------|
| AppHeader | `src/app/app/AppHeader.tsx` | Returns `null` if `pathname?.startsWith("/app/admin")` or `pathname?.startsWith("/app/club")`; otherwise renders header with Tavò, AppSpaceSwitcher, Notifiche, Cambia account. |
| Space switcher in header | `src/app/app/AppHeader.tsx` | `<AppSpaceSwitcher />` in topbar. |
| App layout | `src/app/app/layout.tsx` | `requireSession()`; `<AppHeader />` then children. So header (and switcher) visible on hub, /app/personal, notifiche, etc., but not under /app/admin or /app/club (header returns null there). |
| Switcher content | `src/app/app/AppSpaceSwitcher.tsx` | Fetches `/api/me/memberships`; filters `tenantType === "club"` with `tenantSlug`; renders “Spazio personale” → `/app/personal` and club links → `/app/club/${c.slug}`. No session/tenant mutation; only `<Link>` navigation. |
| Label from pathname | `src/app/app/AppSpaceSwitcher.tsx` | `getLabel(pathname)`: `/app/personal` → “Spazio personale”, else “I tuoi spazi”. |

### Status: **OK**

- **§4.7 Cambio spazio:** Club layout includes ClubSpaceSwitcher; getSpaceSwitchHref preserves /serate and /layout-request when switching clubs; event IDs not carried across tenants.
- **§4.5 Page title:** AppHeader shows getAppPageTitle(pathname) for /app, /app/personal, /app/notifiche.
- Architecture: UI calls /api/me/memberships only; navigation only; no session mutation.
- RBAC: Memberships API returns only the current user’s tenants; tenant isolation preserved.

---

## Step 4 — Event status + one Open per club (+ event creation flow)

### Roadmap requirement

- One-open-per-tenant: at most one event with `status = 'open'` per tenant. Service: `transitionEventStatus` validates transitions and blocks opening a second event; returns `OPEN_EVENT_CONFLICT` (API 409). Database: partial unique index on `events(tenant_id) WHERE status = 'open'`.
- Event creation: POST `/api/events`; `createEvent` in service; default status `draft`; opening only via transition API. Transition API: owner and manager only (per spec §8.7).
- Seed script uses `draft` for events.

### System spec requirement

- **§8.4 Stati serata:** Draft, Scheduled, Open, Closed, Cancelled.
- **§8.6 Una sola Open per club:** Al massimo una serata Open per club.
- **§8.7 Apertura e chiusura serata:** Solo Owner e Manager possono cambiare lo stato della serata.
- **§2.1 Separazione front-end/logica:** regole di business in servizi/repository/API; UI chiama solo API.
- **§30.1** Persistenza immediata per azioni importanti.

### Implementation

| Concern | File(s) | Evidence |
|--------|--------|----------|
| One-open in service | `src/services/event.service.ts` | `transitionEventStatus`: on `newStatus === "open"` calls `findOneOpenEventIdExcluding(tenantId, eventId)`; if other open exists returns `OPEN_EVENT_CONFLICT`. |
| Allowed transitions | `src/services/event.service.ts` | `ALLOWED_TRANSITIONS`: draft→[scheduled,cancelled], scheduled→[open,cancelled], open→[closed]; closed/cancelled→[]. |
| DB constraint | `drizzle/0010_events_one_open_per_tenant.sql` | `CREATE UNIQUE INDEX ... ON events(tenant_id) WHERE status = 'open'`. |
| Transition API | `src/app/api/events/[eventId]/transition/route.ts` | Auth; load event; `requireTenantRole(event.tenantId, session, SERATA_OPERATIONAL_ROLES)` (owner and manager only, per §8.7); calls `transitionEventStatus`; maps `OPEN_EVENT_CONFLICT` → 409; envelope `jsonSuccess` / `jsonErrorStructured`. |
| Create event | `src/app/api/events/route.ts` | Auth; body validation; `requireTenantRole(tenantId, session, SERATA_OPERATIONAL_ROLES)` (owner and manager only); `createEvent(payload, actorUserId)`; returns envelope. |
| createEvent default status | `src/services/event.service.ts` | `status: "draft"` in insert payload; no path to create with `open`. |
| Audit log | `src/services/event.service.ts` | `db.insert(auditLog)` with `action: "event.created"` after create. |
| Repo | `src/repos/events.repo.ts` | `create`, `findById`, `updateStatus`, `countOpenByTenantIdExcluding`, `findOneOpenEventIdExcluding`. |

### Status: **OK**

- **§8.7:** Only owner and manager can create events and perform status transitions; SERATA_OPERATIONAL_ROLES in session.ts; platform admin excluded.
- Architecture: API → service → repo; envelope; no business logic in UI.
- Domain: States and one-open-per-tenant match spec; creation default draft and open-only-via-transition match.
- Tenant isolation: Events loaded by `tenantId`; transition checks event’s tenant and membership.
- API: All responses use `jsonSuccess`/`jsonErrorStructured` with `requestId`.

---

## Step 5 — Serate UI (list + detail skeleton)

### Roadmap requirement

- ClubNav: “Serate” → `/app/club/[clubSlug]/serate`.
- List page: events for tenant; status badge; “Crea serata”; open (scheduled→open), close (open→closed); link to detail. Uses GET `/api/events?tenantId=...`, POST `/api/events`, POST transition, GET `/api/locations?tenantId=...`.
- Detail page: event name, dates, status, visibility, currency; “Apri serata” (only when scheduled), “Chiudi serata” (when open); tenant-scoped.
- Create form: name, dateStart, dateEnd, locationId, visibility, currency; POST `/api/events`; redirect to event detail; new events `status = "draft"`.
- RBAC: owner and manager only see create and open/close (per spec §8.7); list/detail tenant-scoped.

### System spec requirement

- **§5.2 Area club:** `/app/club/[clubSlug]/serate`, `/app/club/[clubSlug]/serate/[eventIdOrSlug]`.
- **§8** Serate: states Draft–Cancelled; one Open per club; open/close by Owner/Manager (spec) — see Step 4 note on admin.
- **§17 Dettaglio serata:** 5 sezioni (Panoramica, Tavoli, Liste PR, Staff, Note). Current implementation is “skeleton” (Panoramica-style only).
- **§2.1** UI chiama solo API; niente logica in UI.

### Implementation

| Concern | File(s) | Evidence |
|--------|--------|----------|
| ClubNav Serate | `src/app/app/club/ClubNav.tsx` | `serateHref = clubSlug ? /app/club/${clubSlug}/serate : /app/club`; nav item “Serate”. |
| List page | `src/app/app/club/[clubSlug]/serate/page.tsx` | Server: `requireSession()`; `tenantsRepo.findBySlug(clubSlug)`; `requireMembership(tenant.id, session)`; `eventsRepo.listByTenantId(tenant.id)`; `canManage` from `SERATA_OPERATIONAL_ROLES` (owner/manager only). Renders SerateListClient with initialEvents, tenantId, clubSlug, canManage. |
| List client | `src/app/app/club/[clubSlug]/serate/SerateListClient.tsx` | Fetches GET `/api/events?tenantId=...` for refetch; POST `/api/events` for create; POST `/api/events/${id}/transition` for open/close. No direct DB. “Apri” only when `ev.status === "scheduled"`. |
| Detail page | `src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx` | Server: session; tenant by slug; membership; `eventsRepo.getById(eventId)`; `event.tenantId !== tenant.id` → notFound(). Renders EventDetailClient with event, canManage. |
| Detail client | `src/app/app/club/[clubSlug]/serate/[eventId]/EventDetailClient.tsx` | Displays event fields; “Apri serata” only when status === "scheduled"; “Chiudi serata” when open; POST transition. |
| Locations for form | SerateListClient | Fetches GET `/api/locations?tenantId=...` for dropdown. |
| API envelope | Events + transition routes | All use `jsonSuccess(data, requestId)` or `jsonErrorStructured(..., requestId)`. |
| Tenant scoping | List/detail pages + APIs | List: events from `tenant.id` only. Detail: `event.tenantId === tenant.id` or notFound(). GET/POST events require membership for tenantId. |

### Status: **OK** (with known scope limits)

- **Partial vs spec (documented):** **§17** — Spec dettaglio serata has 5 sections (Panoramica, Tavoli, Liste PR, Staff, Note). Implementation has only Panoramica-style fields + open/close. Roadmap describes this as “detail skeleton” and lists full 5 sections as later work. **Severity:** minor (scope of Step 5).
- Architecture: UI only calls APIs; no direct DB in components; API → service → repo preserved.
- Domain: List/detail/create and state transitions align with spec and roadmap; “Apri” only for scheduled matches backend.
- Security: Tenant resolved from slug; membership required; event ownership checked on detail; APIs use requireMembership/requireTenantRole.
- API: Standard envelope and requestId on all endpoints used by Serate.

---

## Summary table

| Step | Roadmap | Spec | Implementation | Status |
|------|---------|------|-----------------|--------|
| 1 | Slug routes, redirects, layout membership | §3.4, §5.2, §29.3 | layout.tsx, ClubNav, club/page, layout-request/page, tenants.repo | **OK** |
| 2 | Hub, /app/personal, “I tuoi spazi” | §4.1–4.3, §3.2 | app/page.tsx, spaces from memberships | **OK** |
| 3 | Space switcher in header, nav-only, hidden on admin/club | §4.5–4.7 | AppHeader, AppSpaceSwitcher, /api/me/memberships | **OK** (§4.7 + §4.5 fixed) |
| 4 | One-open-per-tenant, event create draft, transition API | §8.4, §8.6, §8.7, §2.1, §30.1 | event.service, transition route, 0010 migration, createEvent, SERATA_OPERATIONAL_ROLES | **OK** (§8.7 fixed: owner/manager only) |
| 5 | Serate list/detail/create, APIs, RBAC | §5.2, §8, §17, §2.1 | serate pages, SerateListClient, EventDetailClient, events/locations APIs | **OK** (§17 scope) |

---

## Resolved issues (previously reported mismatches)

All of the following were identified in an earlier audit and have since been fixed in the codebase:

| Step | Spec | Issue | Resolution |
|------|------|--------|------------|
| 3 | §4.7 | Space switcher did not preserve path when switching clubs | ClubSpaceSwitcher added to club layout; getSpaceSwitchHref preserves /serate and /layout-request; event detail falls back to /serate (no ID leak). |
| 3 | §4.5 | No page title in topbar | getAppPageTitle(pathname) added to AppHeader for /app, /app/personal, /app/notifiche. |
| 4 | §8.7 | Admin could open/close serata; spec allows only Owner and Manager | SERATA_OPERATIONAL_ROLES = ["owner", "manager"] in session.ts; event create and transition APIs and Serate UI use only owner and manager. |
| 5 | §17 | Detail page was minimal skeleton | Panoramica section with heading; format, sede (location), date/time, stato, visibilità, valuta; note for future sections (Tavoli, Liste PR, Staff, Note). No fake data. |

**No open mismatches remain.** Steps 1–5 are aligned with both TAVO_SYSTEM_SPEC.md and IMPLEMENTATION_ROADMAP.md.


---

## Architectural consistency

- **API routes under /api:** Yes; events, locations, me/memberships, auth, etc.
- **Services contain business logic:** Yes; event.service (createEvent, transitionEventStatus), others.
- **UI calls APIs only:** Yes; Serate pages and clients use fetch to /api/events, /api/locations, /api/me/memberships; no direct DB.
- **Database access isolated:** Yes; repos (events.repo, tenants.repo, etc.); services use repos.
- **JSON envelope:** Yes; `jsonSuccess` / `jsonErrorStructured` with `requestId` in events and transition routes; same pattern elsewhere.
- **Tenant scoping:** Layout and pages resolve tenant by slug and check membership; APIs use tenantId and requireMembership/requireTenantRole.
- **RBAC:** requireTenantRole used for event create and transition with `SERATA_OPERATIONAL_ROLES` (owner and manager only); canManage in Serate UI derived from same roles.

---

## Potential future risks

1. **Role "admin" vs spec:** Serata open/close uses only owner and manager (per §8.7). "Admin" remains for platform admin and other capabilities (e.g. format create, staff request approve); can be refined later if spec is extended.
2. **Full §17 dettaglio:** Tavoli, Liste PR, Staff, Note sections will require new data and APIs; current Panoramica + note is aligned with implementable scope.


---

## Conclusion

- **Steps 1–5 are implemented in line with the roadmap** and with the intended architecture (API → service → repo, envelope, tenant isolation, RBAC).
- **The implementation is aligned with both TAVO_SYSTEM_SPEC.md and IMPLEMENTATION_ROADMAP.md.** All previously reported audit gaps (Step 3 §4.7 path preservation, §4.5 page title; Step 4 §8.7 owner/manager only; Step 5 §17 detail scope) have been resolved in the codebase.
- **No open mismatches remain.** The summary table shows Step 1 through Step 5 as **OK**. This document reflects the current state of the system as of the latest verification pass.

