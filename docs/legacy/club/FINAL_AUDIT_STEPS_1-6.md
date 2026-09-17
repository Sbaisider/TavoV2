> **DOCUMENTO SUPERATO (TS-0.4, 17/09/2026).** Archiviato in `docs/legacy/club/` come
> riferimento storico del solo verticale Club. La fonte di verità su architettura,
> sequenza di lavoro e decisioni è `docs/TAVO_SYSTEM_ROADMAP.md`; le decisioni superate
> sono elencate in `docs/adr/ADR-001-tavo-system.md`. Il contenuto sottostante è
> congelato e non va aggiornato.

# Final Global Audit — Steps 1–6 (Roadmap + System Spec + Current Codebase)

This document verifies that the current Tavò implementation is fully aligned with:

- **docs/IMPLEMENTATION_ROADMAP.md**
- **docs/TAVO_SYSTEM_SPEC.md**
- **docs/ARCHITECTURE_AUDIT_STEPS_1-5.md** (updated state)

Scope: Steps 1 through 6. No fixes are applied in this audit; it is a consistency report.

---

## 1. Mandatory reading summary

The following were read and used as reference:

- **IMPLEMENTATION_ROADMAP.md** — Implementation order, completed steps (1–6), canonical routes, APIs, hardening details for Step 6.
- **TAVO_SYSTEM_SPEC.md** — Domain model, routing, application shell (§4), Serate (§8), RBAC (§8.7, §15), dettaglio serata (§17), Format/Serata (§8.1–8.3), data integrity.
- **ARCHITECTURE_AUDIT_STEPS_1-5.md** — Per-step evidence and status (Steps 1–5 OK; resolved issues §4.5, §4.7, §8.7, §17).

---

## 2. Audit categories applied

For each step the following are evaluated:

- **Architecture** — API routes under `/api`, business logic in services, DB access isolated from UI, UI calls APIs only, standard envelope `{ ok, data|error, requestId }`.
- **Domain model** — Entities and behavior vs spec (tenants, memberships, events, formats, status transitions, one-open-per-tenant).
- **Security / tenant isolation** — Tenant scoping on reads/writes, no cross-tenant leakage, correct tenant resolution.
- **RBAC** — Role checks match spec; serata operations only owner/manager; platform admin not treated as club operational role.
- **API contracts** — Responses use envelope and requestId.
- **Data integrity** — Unique constraints, foreign keys, ON DELETE behavior where applicable (Steps 4–6).

---

## Step 1 — Slug-based club routes with backward-compatible redirects

### Roadmap requirement

- Canonical routes: `/app/club/[clubSlug]`, `/app/club/[clubSlug]/layout-request`. Layout resolves slug → tenant, requires membership.
- Redirects: `/app/club` and `/app/club/layout-request` → single-club slug route or `/app`. Only club tenants counted.
- No change to auth or session shape; only routing and redirects.

### System spec requirement

- **§3.4** Club identificati negli URL tramite **slug**. Pattern `/app/club/[clubSlug]`.
- **§5.2** Area club: `/app/club/[clubSlug]`, `/app/club/[clubSlug]/dashboard`, `/app/club/[clubSlug]/serate`, etc.
- **§29.3** Layout contesto club: `/app/club/[clubSlug]/layout.tsx`.

### Current implementation

| Concern | File(s) | Behavior |
|--------|--------|----------|
| Slug → tenant | `src/app/app/club/[clubSlug]/layout.tsx` | `tenantsRepo.findBySlug(clubSlug)`; `notFound()` if no tenant; redirect if `tenant.type !== "club"`. |
| Membership | `src/app/app/club/[clubSlug]/layout.tsx` | `requireMembership(tenant.id, session)`; redirect to `/app` if no membership. |
| ClubNav | `src/app/app/club/ClubNav.tsx` | `useParams().clubSlug`; links `/app/club/${clubSlug}/serate`, `/app/club/${clubSlug}/layout-request`. |
| Redirect /app/club | `src/app/app/club/page.tsx` | One club → redirect to `/app/club/${slug}`; else `/app`. Club tenants only. |
| Redirect layout-request | `src/app/app/club/layout-request/page.tsx` | Same logic; redirects to slug layout-request or `/app`. |
| Tenant repo | `src/repos/tenants.repo.ts` | `findBySlug(slug)` returns tenant by slug. |

### Audit result

**OK**

### Notes

- Architecture: Layout is server component; no business logic in UI. API usage is in separate routes.
- Domain: Club identified by slug; canonical routes under `/app/club/[clubSlug]`.
- Tenant isolation: All club routes gated by membership for resolved tenant.
- RBAC: Layout checks membership only; role-specific checks in APIs/pages.

---

## Step 2 — Hub: personal workspace + spaces list

### Roadmap requirement

- `/app/personal` as personal workspace landing.
- Hub shows “I tuoi spazi”: Spazio personale card (→ `/app/personal`) and one card per club (→ `/app/club/[slug]`) from memberships.
- Additive routes and UI; no auth/session change.

### System spec requirement

- **§4.1** `/app` è l’hub principale, no redirect automatici iniziali.
- **§4.2** Hub mostra: spazio personale, club a cui l’utente appartiene, richieste/affiliazione, accesso admin, accessi rapidi.
- **§4.3** Workspace personale visibile e cliccabile.
- **§3.2** Modello: workspace personale + zero/uno o più club.

### Current implementation

| Concern | File(s) | Behavior |
|--------|--------|----------|
| Hub at /app | `src/app/app/page.tsx` | No redirect; hub content (hero + “I tuoi spazi” + cards). |
| Spaces | `src/app/app/page.tsx` | `requireSession()`; `userTenantsRepo.findAllByUserId(session.uid)`; builds spaces; clubs filtered by `type === "club"`. |
| Spazio personale | `src/app/app/page.tsx` | Card linking to `/app/personal` (“Spazio personale”). |
| Club cards | `src/app/app/page.tsx` | Link to `/app/club/${club.slug}` per club. |
| /app/personal | Route exists | Personal workspace landing. |

### Audit result

**OK**

### Notes

- Architecture: Hub is server component; data from session + repos; no direct DB in UI.
- Security: Hub protected by `requireSession()`; memberships drive visible spaces only for current user.

---

## Step 3 — Space switcher (topbar)

### Roadmap requirement

- Compact space switcher in shared `AppHeader`. Visible where AppHeader is shown (hub, personal, notifiche); hidden on `/app/admin` and `/app/club`.
- Navigation-only: no session/tenant mutation; route/pathname is source of truth. Dropdown: Spazio personale (→ `/app/personal`) + clubs from memberships (→ `/app/club/[clubSlug]`).
- **Audit gaps addressed:** §4.7 path preservation when switching clubs; §4.5 page title in topbar.

### System spec requirement

- **§4.5** Topbar standard SaaS: space switcher, **page title**, notifications, user menu.
- **§4.6** Space switcher nella topbar; passare tra personale, club A, club B.
- **§4.7** Cambio spazio: mantenere stessa pagina se esiste nel nuovo contesto; altrimenti fallback alla dashboard del nuovo spazio.

### Current implementation

| Concern | File(s) | Behavior |
|--------|--------|----------|
| AppHeader | `src/app/app/AppHeader.tsx` | Returns `null` if pathname starts with `/app/admin` or `/app/club`; else header with Tavò, AppSpaceSwitcher, page title, Notifiche, Cambia account. |
| Page title | `src/app/app/AppHeader.tsx` | `getAppPageTitle(pathname)`: /app → “I tuoi spazi”, /app/personal → “Spazio personale”, /app/notifiche → “Notifiche”. |
| AppSpaceSwitcher | `src/app/app/AppSpaceSwitcher.tsx` | Fetches `/api/me/memberships`; “Spazio personale” → `/app/personal`; clubs → `/app/club/${slug}`. Navigation only. |
| Path preservation (club) | `src/lib/space-switch.ts`, club layout | `getSpaceSwitchHref(pathname, target)`: preserves `/serate` and `/layout-request` when switching clubs; event detail → `/serate` (no event ID leak). ClubSpaceSwitcher in club layout uses this. |

### Audit result

**OK**

### Notes

- §4.5 and §4.7 were previously reported as gaps; ARCHITECTURE_AUDIT_STEPS_1-5.md records them as resolved. Implementation matches.
- Architecture: UI calls only `/api/me/memberships`; no session mutation.

---

## Step 4 — Event status + one Open per club (+ event creation flow)

### Roadmap requirement

- One-open-per-tenant: at most one event with `status = 'open'` per tenant. Service: `transitionEventStatus` blocks opening a second; returns `OPEN_EVENT_CONFLICT` (API 409). Database: partial unique index on `events(tenant_id) WHERE status = 'open'`.
- Event creation: POST `/api/events`; `createEvent` in service; default status `draft`; opening only via transition API.
- Transition and create: **owner and manager only** (per spec §8.7). Seed script uses `draft`.

### System spec requirement

- **§8.4** Stati: Draft, Scheduled, Open, Closed, Cancelled.
- **§8.6** Una sola Open per club.
- **§8.7** Solo Owner e Manager possono cambiare lo stato della serata.
- **§2.1** Regole di business in servizi/API; UI chiama solo API.
- **§30.1** Persistenza immediata per azioni importanti.

### Current implementation

| Concern | File(s) | Behavior |
|--------|--------|----------|
| One-open in service | `src/services/event.service.ts` | `transitionEventStatus`: on `newStatus === "open"` calls `findOneOpenEventIdExcluding(tenantId, eventId)`; if other open exists returns `OPEN_EVENT_CONFLICT`. |
| Allowed transitions | `src/services/event.service.ts` | `ALLOWED_TRANSITIONS`: draft→[scheduled,cancelled], scheduled→[open,cancelled], open→[closed]; closed/cancelled→[]. |
| DB constraint | `drizzle/0010_events_one_open_per_tenant.sql` | `CREATE UNIQUE INDEX ... ON events(tenant_id) WHERE status = 'open'`. |
| Transition API | `src/app/api/events/[eventId]/transition/route.ts` | Auth; load event; `requireTenantRole(event.tenantId, session, SERATA_OPERATIONAL_ROLES)`; calls `transitionEventStatus`; maps `OPEN_EVENT_CONFLICT` → 409; envelope. |
| Create event | `src/app/api/events/route.ts` | Auth; body validation; `requireTenantRole(tenantId, session, SERATA_OPERATIONAL_ROLES)`; `createEvent(payload, actorUserId)`; envelope. |
| SERATA_OPERATIONAL_ROLES | `src/lib/session.ts` | `["owner", "manager"]`; platform admin excluded per §8.7. |
| createEvent default | `src/services/event.service.ts` | `status: "draft"` in insert; audit log `event.created`. |

### Audit result

**OK**

### Notes

- RBAC: Only owner and manager can create events and perform transitions; platform admin is not in SERATA_OPERATIONAL_ROLES.
- API: All responses use `jsonSuccess`/`jsonErrorStructured` with `requestId`.
- Data integrity: One-open-per-tenant enforced in service and by partial unique index.

---

## Step 5 — Serate UI (list + detail)

### Roadmap requirement

- ClubNav: “Serate” → `/app/club/[clubSlug]/serate`.
- List page: events for tenant; status badge; “Crea serata”; open (scheduled→open), close (open→closed); link to detail. Uses GET/POST `/api/events`, POST transition, GET `/api/locations`.
- Detail page: event name, dates, status, visibility, currency; “Apri serata” (only when scheduled), “Chiudi serata” (when open); tenant-scoped.
- Create form: name, dateStart, dateEnd, locationId, visibility, currency; POST `/api/events`; redirect to detail; new events `status = "draft"`.
- RBAC: owner and manager only for create and open/close. Detail page §17: Panoramica section with format, sede, date/time, stato, visibilità, valuta; note for future sections (Tavoli, Liste PR, Staff, Note).

### System spec requirement

- **§5.2** Area club: `/app/club/[clubSlug]/serate`, `/app/club/[clubSlug]/serate/[eventIdOrSlug]`.
- **§8** Serate: states, one Open per club, open/close by Owner/Manager.
- **§17** Dettaglio serata: 5 sezioni (Panoramica, Tavoli, Liste PR, Staff, Note). Current scope: Panoramica implementable; rest later.

### Current implementation

| Concern | File(s) | Behavior |
|--------|--------|----------|
| ClubNav Serate | `src/app/app/club/ClubNav.tsx` | “Serate” → `/app/club/${clubSlug}/serate`. |
| List page | `src/app/app/club/[clubSlug]/serate/page.tsx` | Session; tenant by slug; membership; `eventsRepo.listByTenantId(tenant.id)`; `canManage` from SERATA_OPERATIONAL_ROLES. SerateListClient with initialEvents, tenantId, clubSlug, canManage. |
| List client | `src/app/app/club/[clubSlug]/serate/SerateListClient.tsx` | GET/POST `/api/events`, POST transition; “Apri” only when `ev.status === "scheduled"`. |
| Detail page | `src/app/app/club/[clubSlug]/serate/[eventId]/page.tsx` | Session; tenant by slug; membership; `eventsRepo.getById(eventId)`; `event.tenantId !== tenant.id` → notFound(). Loads format and location name; EventDetailClient with event, format, locationName, canManage. |
| Detail client | `src/app/app/club/[clubSlug]/serate/[eventId]/EventDetailClient.tsx` | Section “Panoramica” (heading + card): Nome, Format (if set), Sede, date/time, Stato, Visibilità, Valuta; open/close actions when canManage. Note: “Le sezioni Tavoli, Liste PR, Staff e Note saranno disponibili nelle prossime versioni.” |
| API envelope | Events, transition, locations | All use `jsonSuccess`/`jsonErrorStructured` with `requestId`. |

### Audit result

**OK** (with known scope limits)

### Notes

- §17: Spec has 5 sections; only Panoramica is implemented with real data. Roadmap and audit doc treat this as acceptable scope for Step 5; no fake sections.
- Severity of “not all §17 sections” is **minor** (scope of step).
- Architecture: UI calls APIs only; no direct DB in components.

---

## Step 6 — Format (optional entity) — Fully completed (100%)

### Roadmap requirement

- Format as organizational container per spec §8.2–8.3. `formats` table (tenant-scoped); optional `format_id` on `events`.
- GET `/api/formats?tenantId=...` (ORDER BY name ASC); POST `/api/formats` (owner/admin/manager); name 2–80 chars, description max 500; duplicate → explicit check + 409 `DUPLICATE_FORMAT_NAME`.
- POST `/api/events` accepts optional `formatId` (validated same-tenant in API and service).
- DB: UNIQUE(tenant_id, name) on formats; **events.format_id** FK with **ON DELETE SET NULL** (migration 0013).
- UI: Serate list Format column; create form Format dropdown and “Aggiungi format”; detail Panoramica shows Format; duplicate error message.

### System spec requirement

- **§8.1–8.3** Modello Format + Serata; Format solo organizzativo; campi minimi: id, club/tenant id, nome, descrizione opzionale.
- **§2.1** Logica in servizi/API; UI chiama solo API.

### Current implementation

| Concern | File(s) | Behavior |
|--------|--------|----------|
| formats table | `src/db/schema.ts` | `formats`: id, tenantId, name, description, createdAt. |
| events.formatId | `src/db/schema.ts` | `events.formatId` references `formats.id` (nullable). |
| UNIQUE(tenant_id, name) | `drizzle/0012_formats_tenant_name_unique.sql` | `CREATE UNIQUE INDEX formats_tenant_name_unique ON formats(tenant_id, name)`. |
| ON DELETE SET NULL | `drizzle/0013_events_format_id_on_delete_set_null.sql` | events table recreated with `format_id REFERENCES formats(id) ON DELETE SET NULL`; data copied; partial unique index `events_one_open_per_tenant` restored. |
| formats repo | `src/repos/formats.repo.ts` | `listByTenantId` (ORDER BY name ASC), `getById`, `findByNameAndTenantId`, `create`. |
| GET /api/formats | `src/app/api/formats/route.ts` | requireAuth; requireMembership(tenantId); `formatsRepo.listByTenantId(tenantId)`; jsonSuccess(list, requestId). |
| POST /api/formats | `src/app/api/formats/route.ts` | requireAuth; body validation (name 2–80, description max 500); requireTenantRole(tenantId, ALLOWED_ROLES); **findByNameAndTenantId** before insert → 409 DUPLICATE_FORMAT_NAME; try/catch on create for race → 409; jsonSuccess/jsonErrorStructured with requestId. |
| createEvent format check | `src/services/event.service.ts` | When `payload.formatId`: getById; if !format return error; if format.tenantId !== payload.tenantId return error. |
| POST /api/events formatId | `src/app/api/events/route.ts` | If formatId provided: formatsRepo.getById + tenantId check; requireTenantRole(SERATA_OPERATIONAL_ROLES); createEvent(payload). |
| Serate UI | Serate list/detail/create clients | List: Format column; create: Format dropdown + “Aggiungi format”; detail: Panoramica shows Format when set; duplicate format message from API. |

### Audit result

**OK**

### Notes

- Data integrity: UNIQUE(tenant_id, name); FK format_id ON DELETE SET NULL; service-level format-tenant validation on event create.
- Duplicate handling: Explicit `findByNameAndTenantId` before insert; 409 with stable code `DUPLICATE_FORMAT_NAME`; fallback catch for unique violation.
- RBAC: Format create uses ALLOWED_ROLES ["owner", "admin", "manager"]; event create uses SERATA_OPERATIONAL_ROLES (owner, manager). Spec §8.7 applies to open/close; format create is broader (admin allowed for format creation).
- API: All format and event endpoints use standard envelope and requestId.

---

## 3. Summary table — Steps 1–6

| Step | Roadmap | Spec | Implementation | Result |
|------|---------|------|-----------------|--------|
| 1 | Slug routes, redirects, layout membership | §3.4, §5.2, §29.3 | layout.tsx, ClubNav, club/page, layout-request/page, tenants.repo | **OK** |
| 2 | Hub, /app/personal, “I tuoi spazi” | §4.1–4.3, §3.2 | app/page.tsx, spaces from memberships | **OK** |
| 3 | Space switcher, path preservation, page title | §4.5–4.7 | AppHeader, AppSpaceSwitcher, getSpaceSwitchHref, getAppPageTitle, ClubSpaceSwitcher | **OK** |
| 4 | One-open-per-tenant, event create draft, transition | §8.4, §8.6, §8.7, §2.1, §30.1 | event.service, transition route, 0010 migration, SERATA_OPERATIONAL_ROLES | **OK** |
| 5 | Serate list/detail/create, RBAC, §17 scope | §5.2, §8, §17 | serate pages, SerateListClient, EventDetailClient, Panoramica + note | **OK** |
| 6 | Format entity, APIs, UI, DB integrity | §8.1–8.3, §2.1 | formats table/repo/API, events.formatId, 0012/0013 migrations, event.service format check | **OK** |

---

## 4. Open mismatches

**None.**

All steps align with the roadmap and with the system spec within the documented scope (e.g. §17 dettaglio: only Panoramica implemented; full 5 sections deferred).

---

## 5. Resolved issues (for reference)

These were previously reported in ARCHITECTURE_AUDIT_STEPS_1-5.md and are fixed in the codebase:

- **Step 3 §4.7** — Space switcher did not preserve path when switching clubs → ClubSpaceSwitcher + getSpaceSwitchHref preserve /serate and /layout-request; event detail → /serate.
- **Step 3 §4.5** — No page title in topbar → getAppPageTitle(pathname) in AppHeader.
- **Step 4 §8.7** — Admin could open/close serata → SERATA_OPERATIONAL_ROLES = ["owner", "manager"] only.
- **Step 5 §17** — Detail page minimal skeleton → Panoramica section with format, sede, date/time, stato, visibilità, valuta; note for future sections.

---

## 6. Architectural consistency

- **API routes under /api:** Yes; events, formats, locations, me/memberships, auth, etc.
- **Business logic in services:** Yes; event.service (createEvent, transitionEventStatus, format-tenant check), others.
- **UI calls APIs only:** Yes; Serate pages/clients use fetch to /api/events, /api/formats, /api/locations; no direct DB.
- **Database access isolated:** Yes; repos (events.repo, formats.repo, tenants.repo, etc.); services use repos.
- **JSON envelope:** Yes; jsonSuccess / jsonErrorStructured with requestId in events, formats, transition, locations, and other audited routes.
- **Tenant scoping:** Layout and pages resolve tenant by slug and check membership; APIs use tenantId and requireMembership/requireTenantRole.
- **RBAC:** requireTenantRole for event create/transition with SERATA_OPERATIONAL_ROLES (owner, manager); format create with owner/admin/manager; canManage in Serate UI from same roles.
- **Data integrity (Steps 4–6):** One-open-per-tenant partial unique index; UNIQUE(tenant_id, name) on formats; events.format_id FK ON DELETE SET NULL.

---

## 7. RBAC and platform admin

Per TAVO_SYSTEM_SPEC §8.7 and §15.1–15.2, only **Owner** and **Manager** may open/close serata. The codebase:

- Uses `SERATA_OPERATIONAL_ROLES = ["owner", "manager"]` in `src/lib/session.ts`.
- Event create and transition APIs use `requireTenantRole(..., SERATA_OPERATIONAL_ROLES)`.
- Platform admin (tenantId "system", role "admin") is **not** in SERATA_OPERATIONAL_ROLES and is therefore **not** treated as a club operational role for serata actions.

**OK** — Tavò platform admin is not incorrectly treated as a club operational role.

---

## 8. Potential future risks (unchanged)

1. **Role "admin":** Format create allows owner, admin, manager; serata open/close allows only owner, manager. Admin remains for platform and other capabilities; can be refined if spec is extended.
2. **Full §17 dettaglio:** Tavoli, Liste PR, Staff, Note require new data and APIs; current Panoramica + note is aligned with implementable scope.
3. **Schema vs migration:** Drizzle schema does not express ON DELETE SET NULL for events.formatId; the behavior is enforced in migration 0013. Acceptable; migration is source of truth for SQLite.

---

## 9. Conclusion

- **Steps 1–6 are implemented in line with the roadmap** and with the intended architecture (API → service → repo, envelope, tenant isolation, RBAC).
- **The implementation is aligned with both TAVO_SYSTEM_SPEC.md and IMPLEMENTATION_ROADMAP.md** within the documented scope for each step.
- **No open mismatches remain.** All audit categories (architecture, domain model, security/tenant isolation, RBAC, API contracts, data integrity) are satisfied for Steps 1–6.
- **The Tavò foundation is solid enough to move to Step 7** (archive and close flow, per roadmap).

---

## 10. Verification checklist (Steps 1–6)

- [x] Slug-based club routes and redirects work; layout resolves tenant and membership.
- [x] Hub shows personal + club spaces; /app/personal exists.
- [x] Space switcher in topbar; path preserved when switching clubs (/serate, /layout-request); page title shown where AppHeader is visible.
- [x] One-open-per-tenant enforced (service + DB); event create defaults to draft; only owner/manager create and transition.
- [x] Serate list/detail/create use APIs only; Panoramica section and note for future sections; RBAC enforced.
- [x] Format list/create API with envelope; duplicate format → 409 DUPLICATE_FORMAT_NAME; event create validates formatId same-tenant (API + service); UNIQUE(tenant_id, name); events.format_id ON DELETE SET NULL; UI shows format in list, detail, create.
- [x] No regressions: event lifecycle (draft default, scheduled→open, one-open-per-tenant) unchanged.
